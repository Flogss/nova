import { createHash, randomUUID } from 'node:crypto'
import { constants as fsConstants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import PostalMime, { addressParser } from 'postal-mime'
import { fetch } from 'undici'
import type { BrowserContext, Page } from 'patchright'
import type {
  Api, AppEvent, AppState, EngineInfo, FixAction, Group, LaunchCheck, Mailbox, MailMessage, Manifest, Profile, Proxy, ProxyInput, ProxyTestResult, ProxyType,
  ProfileDocument, PublicProxy, Session, Size, StoredMail,
} from '../shared/types'
import { APP_NAME, FILE_EXT } from '../shared/brand'
import { IONOS_URL, OUTLOOK_URL, PROXY_TEST_TTL_MS } from '../shared/constants'
import { countryFromLocale, countryName, ipPhrase } from '../shared/countries'
import { colorForIndex, detectCarrier, initialsOf, isRefusal, newMails, parseTrackingNumbers, webmailOf } from '../shared/derive'
import { resolveSite } from '../shared/presets'
import { applyProfilePatch, autoSettings, expectedChecks, makeProfile, pickWindow, tetherSource } from '../shared/profile'
import { parseProxyList } from '../shared/proxyparse'
import { uniqueSeed } from '../shared/random'
import { ProxyInputZ, isEmail } from '../shared/schemas'
import { computeScore } from '../shared/score'
import { computeDashboard } from '../shared/stats'
import { detectChrome } from './engine/chrome'
import { evaluateLeaks, probePage } from './engine/checks'
import { minimizeWindow, openContext } from './engine/launcher'
import { IONOS_IMAP, collectNewPdfs, collectPdfs, listMessages, markSeen, readMessage, trash, withImap, type ImapServer } from './mail/imap'
import { contentOf, pdfsIn, toEml, type Pdf } from './mail/mime'
import { domainSetup, download, incoming, registerDomain, send, type Account } from './mail/resend'
import { networkSignature, onIphoneHotspot } from './proxy/network'
import { openRelay, type Relay, type Upstream } from './proxy/relay'
import { runProxyTest } from './proxy/tester'
import { runRobot } from './robot/robot'
import { pickWarmups, startScheduler } from './robot/scheduler'
import { baseDomain } from './robot/sites'
import { createSaver, loadDb } from './store/db'
import { decryptManifest, encryptManifest, readProfileFiles, writeProfileFiles } from './transfer/transfer'

export interface Bounds { x: number; y: number; width: number; height: number }
export interface MenuItem { label?: string; click?: () => void; enabled?: boolean; separator?: boolean }

/** Tout ce qui dépend d'Electron, fourni par index.ts : le cœur reste testable sous Node. */
export interface Host {
  dataDir: string
  version: string
  seal(plain: string): string
  unseal(sealed?: string): string | undefined
  display(): { screen: Size; workArea: Size }
  pushState(s: AppState): void
  pushEvent(e: AppEvent): void
  showToast(profileId: string, bounds: Bounds): void
  closeToast(profileId: string): void
  saveFile(defaultName: string): Promise<string | undefined>
  openFile(): Promise<string | undefined>
  /** Plusieurs fichiers quelconques (documents d'un profil). */
  openFiles(): Promise<string[]>
  /** Corbeille du système : récupérable, contrairement à une suppression. */
  trashItem(path: string): Promise<void>
  chooseChrome(): Promise<string | undefined>
  /** Fiche d'un profil dans sa propre fenêtre, gardée au premier plan. */
  openSheetWindow(profileId: string, title: string): void
  /** Boîte mail sans profil : fenêtre de l'app avec sa propre session, sur la connexion de l'ordinateur. */
  openMailWindow(key: string, title: string, url: string): void
  /** Serveurs mail d'un domaine. `fresh` : lus à la source, sans le cache DNS. */
  resolveMx(domain: string, fresh?: boolean): Promise<{ exchange: string; priority: number }[]>
  copyText(text: string): void
  /** Serveurs de remplacement (tests). */
  imapServer?: ImapServer
  resendUrl?: string
  openPath(path: string): void
  openUrl(url: string): void
  popupMenu(items: MenuItem[]): void
}

export type Core = Omit<Api, 'onState' | 'onEvent'> & {
  shutdown(): Promise<void>
  /** Passage automatique sur les mails (toutes les 5 min ; appelé à la main dans les tests). */
  checkMail(): Promise<void>
}

type Kind = 'manual' | 'warmup' | 'generation' | 'transfer'
interface Runtime { kind: Kind; index: number; ctx?: BrowserContext; relay?: Relay; abort?: AbortController; done?: Promise<void>; timer?: NodeJS.Timeout; checked?: Promise<boolean> }

// Proxy injoignable : export et import ouvrent Chrome sans aucun trafic réseau.
const BLACKHOLE = 'http://127.0.0.1:9'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const nowIso = () => new Date().toISOString()
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0]
const NO_TETHER = "Partage de connexion non détecté : connectez l'ordinateur au partage de connexion de votre téléphone (l'IP actuelle n'est pas une IP mobile)."
const tetherTaken = (name: string) => `« ${name} » utilise déjà le partage de connexion : un seul profil à la fois sur la même IP.`

/** Nom de fichier sans caractère interdit. */
const safeName = (name: string) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100)

export function createCore(host: Host): Core {
  const dbFile = join(host.dataDir, 'data', 'db.json')
  const { db, corrupt } = loadDb(dbFile)
  const saver = createSaver(dbFile, () => db)
  let engine: EngineInfo = detectChrome(db.settings.chromePath)
  let notice = corrupt ? `Base de données illisible : copie conservée (${corrupt}), nouvelle base créée.` : undefined
  const runtimes = new Map<string, Runtime>()
  const leaks: AppState['leaks'] = {}

  // ---------- accès ----------

  const profileDir = (id: string) => join(host.dataDir, 'profiles', id, 'chrome')
  const profile = (id: string) => {
    const p = db.profiles.find((x) => x.id === id)
    if (!p) throw new Error('Profil introuvable')
    return p
  }
  const proxy = (id: string) => {
    const x = db.proxies.find((p) => p.id === id)
    if (!x) throw new Error('Proxy introuvable')
    return x
  }
  const alive = (p: Profile) => db.profiles.includes(p)
  const proxyOf = (p: Profile) => db.proxies.find((x) => x.id === p.proxyId)
  const tethering = (p: Profile) => p.network === 'tethering'
  /** Source réseau du profil pour le score et les contrôles : son proxy, ou le partage de connexion. */
  const sourceOf = (p: Profile) => tetherSource(p) ?? proxyOf(p)
  const owner = (proxyId: string) => db.profiles.find((p) => p.proxyId === proxyId)
  const seeds = () => db.profiles.map((p) => p.fingerprint.seed)
  /** Nouveau tirage des réglages du profil, appliqué au prochain lancement. */
  const redraw = (p: Profile) => {
    p.fingerprint.seed = uniqueSeed(seeds())
    p.fingerprint.window = pickWindow(p.fingerprint.seed, host.display().workArea)
  }
  const seedUnique = (p: Profile) => db.profiles.filter((x) => x.fingerprint.seed === p.fingerprint.seed).length === 1
  const running = () => [...runtimes].filter(([, r]) => r.kind === 'manual').map(([id]) => id)
  const robotsActive = () => [...runtimes.values()].filter((r) => r.kind === 'warmup' || r.kind === 'generation').length
  const requiredCountry = (p?: Profile) => (p?.targetSite ? resolveSite(p.targetSite)?.country : undefined)
  const upstream = (x: Proxy): Upstream => ({ protocol: x.protocol, host: x.host, port: x.port, username: x.username, password: host.unseal(x.passwordEnc) })
  const assertFreeProxy = (proxyId: string | null | undefined, profileId?: string) => {
    if (!proxyId) return
    proxy(proxyId)
    const o = owner(proxyId)
    if (o && o.id !== profileId) throw new Error('Ce proxy est déjà attribué à un autre profil')
  }
  const assertChrome = () => {
    if (!engine.found || !engine.path) throw new Error('Google Chrome est introuvable : installez-le ou indiquez son chemin dans les réglages.')
    return engine.path
  }

  // ---------- état poussé vers l'interface ----------

  const pub = (x: Proxy): PublicProxy => {
    const { passwordEnc, ...rest } = x
    return { ...rest, hasPassword: !!passwordEnc, assignedProfileId: owner(x.id)?.id }
  }
  const scoreOf = (p: Profile) => computeScore(p, sourceOf(p), { seedUnique: seedUnique(p), installedMajor: engine.major })
  const domainOf = (email: string) => email.split('@')[1].toLowerCase()
  function snapshot(): AppState {
    for (const p of db.profiles) p.score = scoreOf(p).total
    return structuredClone({
      profiles: db.profiles, proxies: db.proxies.map(pub), groups: db.groups, settings: db.settings, running: running(), engine, parcels: db.parcels, mails: db.mails,
      // En attente sans Resend : mise en place IONOS d'une ancienne version, jamais terminée.
      mailboxes: db.mailboxes.filter((b) => b.domainId || !b.pending).map((b) => ({ user: b.user, domain: domainOf(b.user), autoPdf: b.autoPdf, pending: b.pending, resend: !!b.domainId })),
      hiddenSenders: db.hiddenSenders,
      leaks, dataDir: host.dataDir, version: host.version,
    })
  }
  let pushTimer: NodeJS.Timeout | undefined
  const push = () => {
    saver.schedule()
    pushTimer ??= setTimeout(() => {
      pushTimer = undefined
      host.pushState(snapshot())
    }, 100)
  }
  const emit = (e: AppEvent) => host.pushEvent(e)
  const toast = (level: 'success' | 'info' | 'error', message: string) => emit({ type: 'toast', level, message })

  // ---------- proxys ----------

  const test = (u: Upstream | null, type: ProxyType, eventId: string, required?: string) =>
    runProxyTest(u, type, {
      provider: db.settings.ipIntel.provider, apiKey: db.settings.ipIntel.apiKey, fraudKey: db.settings.ipIntel.fraudKey, latencyWarnMs: db.settings.latencyWarnMs, requiredCountry: required,
      emit: (step, status, value) => emit({ type: 'proxy-test-step', proxyId: eventId, step, status, value }),
    })

  async function testStored(x: Proxy): Promise<ProxyTestResult> {
    const r = await test(upstream(x), x.type, x.id, requiredCountry(owner(x.id)))
    if (db.proxies.includes(x)) {
      x.lastTest = r
      if (r.exitIp) x.ipHistory = [...x.ipHistory, { ip: r.exitIp, at: r.at }].slice(-10)
      push()
    }
    return r
  }

  // ---------- partage de connexion (profil sans proxy) ----------

  /** Dernier test de la connexion directe : réutilisé tant que le réseau de l'ordinateur ne change pas. */
  let lastNet: { sig: string; r: ProxyTestResult; mobile: boolean; at: number } | undefined
  async function checkConnection(eventId: string, required?: string, fresh = false) {
    const sig = networkSignature()
    if (!fresh && lastNet?.sig === sig && lastNet.r.ok && Date.now() - lastNet.at < PROXY_TEST_TTL_MS) return lastNet
    const r = await test(null, 'mobile', eventId, required)
    // IP cellulaire selon le service IP, ou ordinateur relié seulement au partage de connexion d'un iPhone.
    const mobile = r.ok && (r.detectedType === 'mobile' || onIphoneHotspot(sig))
    if (mobile) r.detectedType = 'mobile'
    else if (r.ok) Object.assign(r, { health: 'risky', reasons: [...r.reasons, "IP non mobile : l'ordinateur n'est pas sur le partage de connexion d'un téléphone."] })
    lastNet = { sig, r, mobile, at: Date.now() }
    return lastNet
  }
  /** Test mobile encore valable pour le réseau actuel (création, passage au partage de connexion). */
  const freshNet = () => (lastNet?.mobile && lastNet.sig === networkSignature() ? lastNet.r : undefined)
  /** Tous les profils en partage de connexion sortent par la même IP : un seul à la fois. */
  const tetherBusy = (id: string) => db.profiles.find((x) => x.id !== id && tethering(x) && runtimes.has(x.id) && runtimes.get(x.id)!.kind !== 'transfer')
  /** Garde du relais : si le réseau de l'ordinateur change (partage coupé, Wi-Fi repris), plus rien ne sort pour ce profil. */
  function netGuard(p: Profile, sig: string) {
    let warned = false
    return () => {
      const ok = networkSignature() === sig
      if (!ok && !warned) {
        warned = true
        toast('error', `${p.name} : partage de connexion perdu, connexions du profil bloquées. Fermez le profil et relancez-le.`)
      }
      return ok
    }
  }

  function addProxyRaw(input: ProxyInput): Proxy {
    const x: Proxy = {
      id: randomUUID(), protocol: input.protocol, host: input.host, port: input.port, username: input.username || undefined,
      passwordEnc: input.username && input.password ? host.seal(input.password) : undefined, type: input.type, mode: input.mode,
      rotationUrl: input.rotationUrl || undefined, label: input.label || undefined, ipHistory: [], createdAt: nowIso(),
    }
    db.proxies.push(x)
    return x
  }

  // ---------- lancement ----------

  /** Fenêtre du profil, réduite à l'écran du moment (moniteur débranché) : plus grande que l'écran, elle paraîtrait fausse. */
  const windowOf = (p: Profile) => {
    const { workArea } = host.display()
    return { width: Math.min(p.fingerprint.window.width, workArea.width), height: Math.min(p.fingerprint.window.height, workArea.height) }
  }

  /** Fenêtres en cascade à partir de (80, 60), sans sortir de l'écran ; sert aussi à placer le toast. */
  function cascade(p: Profile) {
    const used = new Set([...runtimes.values()].filter((r) => r.kind === 'manual').map((r) => r.index))
    let index = 0
    while (used.has(index)) index++
    const k = index % 8
    const { workArea } = host.display()
    const size = windowOf(p)
    return { x: Math.min(80 + 32 * k, workArea.width - size.width), y: Math.min(60 + 32 * k, workArea.height - size.height), ...size, index }
  }

  async function preChecks(p: Profile) {
    const px = proxyOf(p)
    const tether = tethering(p)
    const who = tether ? 'du téléphone' : 'du proxy'
    const checks = expectedChecks(p, sourceOf(p), engine)
    const send = (c: LaunchCheck) => emit({ type: 'launch-check', id: p.id, check: { ...c } })
    let t = tether ? p.tetherTest : px?.lastTest
    let sig: string | undefined
    for (const c of checks) {
      const started = Date.now()
      c.status = 'running'
      send(c)
      const fail = (detail: string, fix?: FixAction) => {
        Object.assign(c, { status: 'fail', detail, fix })
        send(c)
        return { ok: false as const, checks }
      }
      if (c.key === 'browser' && !engine.found) return fail('Google Chrome est introuvable : installez-le ou indiquez son chemin dans les réglages.')
      if (c.key === 'fingerprint' && !seedUnique(p)) return fail("Empreinte identique à celle d'un autre profil.", 'regenerateFingerprint')
      if (c.key === 'proxy' && tether) {
        const busy = tetherBusy(p.id)
        if (busy) return fail(tetherTaken(busy.name))
        const net = await checkConnection('tether', requiredCountry(p))
        t = p.tetherTest = net.r
        sig = net.sig
        push()
        if (!t.ok) return fail('Pas de connexion internet.')
        if (!net.mobile) return fail(NO_TETHER)
        if (t.blacklists.some((b) => b.listed)) return fail("IP du téléphone en liste noire : activez puis coupez le mode avion du téléphone pour changer d'IP.")
        c.value = expectedChecks(p, sourceOf(p), engine).find((x) => x.key === 'proxy')!.value
      } else if (c.key === 'proxy') {
        if (!px) return fail('Aucun proxy attribué à ce profil.', 'changeProxy')
        if (!t?.ok || Date.now() - Date.parse(t.at) > PROXY_TEST_TTL_MS) t = await testStored(px)
        if (!t.ok) return fail('Proxy injoignable.', 'changeProxy')
        if (t.blacklists.some((b) => b.listed)) return fail('IP du proxy en liste noire.', 'changeProxy')
        c.value = expectedChecks(p, px, engine).find((x) => x.key === 'proxy')!.value
      }
      const req = requiredCountry(p)
      if (c.key === 'site' && req && t?.country !== req) return fail(`Le site exige une ${ipPhrase(req)} (${tether ? 'téléphone' : 'proxy'} : ${countryName(t?.country) ?? 'inconnu'}).`, 'changeProxy')
      if (c.key === 'timezone' || c.key === 'language') {
        const bad = c.key === 'timezone' ? !!t?.timezone && p.timezone !== t.timezone : !!t?.country && countryFromLocale(p.locale) !== t.country
        if (bad && p.auto) {
          Object.assign(p, autoSettings(p.targetSite, p.fingerprint.seed, t))
          p.updatedAt = nowIso()
          push()
        } else if (bad) {
          return fail(c.key === 'timezone' ? `Fuseau ${who} : ${t?.timezone}.` : `IP ${who} située ${countryName(t?.country) ? `en ${countryName(t?.country)}` : 'ailleurs'}.`, 'alignSettings')
        }
        c.value = c.key === 'timezone' ? p.timezone : p.locale
      }
      if (c.key === 'webrtc' && p.lastLeakCheck?.webrtcLeak === true) {
        // Signalée une fois : le prochain lancement refait le contrôle au lieu de bloquer le profil indéfiniment.
        p.lastLeakCheck.webrtcLeak = null
        push()
        return fail('Fuite détectée au dernier lancement.')
      }
      await sleep(180 - (Date.now() - started))
      c.status = 'ok'
      send(c)
    }
    return { ok: true as const, checks, px: tether ? undefined : px, test: t, sig }
  }

  async function fetchRealIp(): Promise<string | undefined> {
    try {
      const r = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(5000) })
      return ((await r.json()) as { ip?: string }).ip
    } catch {
      return undefined
    }
  }

  /** Contrôles après lancement (toast natif sur la fenêtre Chrome), puis ouverture du site cible si tout est sain. Renvoie true sans fuite. */
  async function postLaunch(p: Profile, ctx: BrowserContext, test: ProxyTestResult | undefined, pos: Bounds): Promise<boolean> {
    const expected = { ip: test?.exitIp, timezone: p.timezone, language: p.languages[0], webrtcIps: [], webdriver: false }
    leaks[p.id] = { steps: evaluateLeaks(p, expected, { test, seedUnique: seedUnique(p) }).steps.map((s) => ({ ...s, status: 'pending' as const })), done: false, ok: false }
    push()
    host.showToast(p.id, { x: pos.x + pos.width - 300 - 24, y: pos.y + 96, width: 300, height: 236 })
    try {
      const page = ctx.pages()[0] ?? (await ctx.newPage())
      // En partage de connexion, l'IP de l'ordinateur est celle du téléphone : rien à comparer.
      const [probe, realIp] = await Promise.all([probePage(page), tethering(p) ? undefined : fetchRealIp()])
      const v = evaluateLeaks(p, probe, { test, realIp, seedUnique: seedUnique(p) })
      for (let i = 0; i < v.steps.length; i++) {
        const l = leaks[p.id]
        if (!l) return false
        l.steps[i] = v.steps[i]
        push()
        await sleep(350)
      }
      if (leaks[p.id]) Object.assign(leaks[p.id], { done: true, ok: !v.failed, failed: v.failed })
      if (alive(p)) p.lastLeakCheck = v.check
      push()
      // En cas de fuite, on n'ouvre surtout pas le site cible.
      const target = !v.failed && p.targetSite ? resolveSite(p.targetSite)?.startUrl : undefined
      if (target && !page.isClosed()) await page.goto(target, { waitUntil: 'commit' }).catch(() => {})
      return !v.failed
    } catch (e) {
      if (leaks[p.id]) Object.assign(leaks[p.id], { done: true, ok: false, failed: `Contrôles impossibles : ${msg(e)}` })
      push()
      return false
    }
  }

  // ---------- Documents du profil : profiles/<id>/documents ----------
  const docsDir = (id: string) => join(host.dataDir, 'profiles', id, 'documents')
  function docPath(id: string, name: string) {
    if (basename(name) !== name || name.startsWith('.')) throw new Error('Nom de document invalide')
    return join(docsDir(id), name)
  }
  function listDocs(id: string): ProfileDocument[] {
    if (!existsSync(docsDir(id))) return []
    return readdirSync(docsDir(id), { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => {
        const st = statSync(join(docsDir(id), e.name))
        return { name: e.name, size: st.size, addedAt: st.mtime.toISOString() }
      })
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
  }
  /** « facture.pdf », puis « facture (2).pdf »… : on n'écrase jamais un document. */
  function freeName(dir: string, name: string) {
    const clean = name.replace(/^\.+/, '') || 'document'
    const ext = extname(clean)
    let n = clean
    for (let i = 2; existsSync(join(dir, n)); i++) n = `${clean.slice(0, clean.length - ext.length)} (${i})${ext}`
    return n
  }
  const writeDoc = (id: string, name: string, write: (dest: string) => void) => writeIn(docsDir(id), name, write)
  function writeIn(dir: string, name: string, write: (dest: string) => void) {
    mkdirSync(dir, { recursive: true })
    const dest = join(dir, freeName(dir, name))
    write(dest)
    const now = new Date()
    utimesSync(dest, now, now) // date d'ajout, pas celle du fichier d'origine
    return basename(dest)
  }

  // ---------- Mails du domaine ----------
  const mailPdfDir = join(host.dataDir, 'mail-pdf')
  const mailDir = join(host.dataDir, 'mail')
  const boxOf = (domain: string) => db.mailboxes.find((x) => domainOf(x.user) === domain)
  function mailbox(domain: string) {
    const b = boxOf(domain)
    if (!b || b.pending) throw new Error('Boîte mail non connectée')
    return b
  }
  function secretOf(b: Mailbox) {
    const s = host.unseal(b.passwordEnc)
    if (!s) throw new Error(b.domainId ? 'Clé Resend illisible : collez-la de nouveau' : `Mot de passe de ${b.user} illisible : déconnectez la boîte puis reconnectez-la`)
    return s
  }
  const login = (b: Mailbox) => ({ ...(host.imapServer ?? IONOS_IMAP), user: b.user, pass: secretOf(b) })
  const account = (b: Mailbox): Account => ({ key: secretOf(b), url: host.resendUrl })
  /** PDF rangés dans les documents du profil destinataire, sinon dans mail-pdf/<adresse>. */
  function savePdfs(b: Mailbox, to: string[], pdfs: Pdf[]) {
    const mine = to.filter((a) => domainOf(a) === domainOf(b.user))
    const owner = db.profiles.find((p) => mine.includes(p.identity?.email?.toLowerCase() ?? ''))?.id ?? db.mails.find((m) => m.profileId && mine.includes(m.email.toLowerCase()))?.profileId
    const dir = owner ? docsDir(owner) : join(mailPdfDir, (mine[0] ?? 'autres').replace(/[^a-z0-9@._+-]/g, '_'))
    for (const f of pdfs) writeIn(dir, `${safeName(f.name.replace(/\.pdf$/i, ''))}.pdf`, (dest) => writeFileSync(dest, f.data, { flag: 'wx' }))
    return pdfs.length
  }
  const pdfToast = (b: Mailbox, n: number) => n && toast('success', `${n} PDF ${n > 1 ? 'enregistrés' : 'enregistré'} depuis ${domainOf(b.user)}`)

  async function imapPdfs(b: Mailbox) {
    let n = 0
    try {
      await withImap(login(b), (c) =>
        collectNewPdfs(c, b.cursor, (to, from, pdfs) => {
          if (b.autoPdf && !db.hiddenSenders.includes(from)) n += savePdfs(b, to, pdfs)
        }, (cur) => {
          b.cursor = cur
          saver.schedule()
        }),
      )
    } finally {
      pdfToast(b, n)
    }
  }

  // Resend ne garde les mails que 30 jours : chacun est copié dans `mail`, avec son original (.eml).
  const saveEml = (m: { date: string; subject: string }, eml: Buffer) =>
    writeIn(mailDir, `${safeName(`${m.date.slice(0, 10)} ${m.subject || 'Sans objet'}`)}.eml`, (dest) => writeFileSync(dest, eml, { flag: 'wx' }))
  /** shortcut: la liste des mails reste dans db.json, à sortir dans son propre fichier au-delà de 10 000 mails. */
  function keep(m: Omit<StoredMail, 'uid' | 'file'>, eml?: Buffer) {
    db.messages.push({ ...m, uid: (db.messages.at(-1)?.uid ?? 0) + 1, file: eml && saveEml(m, eml) })
    saver.schedule()
  }
  async function copyNew(b: Mailbox) {
    let n = 0
    try {
      for await (const m of incoming(account(b), new Set(db.messages.map((x) => x.id)))) {
        if (!db.mailboxes.includes(b)) return // déconnectée pendant la copie
        const p = m.eml && (await PostalMime.parse(m.eml).catch(() => undefined))
        const from = p?.from ?? addressParser(m.from)[0]
        const people = [...(p?.to ?? []), ...(p?.cc ?? []), ...m.to.flatMap((x) => addressParser(x))].flatMap((a) => a.group ?? [a])
        const to = [...new Set(people.map((a) => a.address?.toLowerCase() ?? ''))].filter(isEmail)
        const pdfs = p ? pdfsIn(p) : []
        const mail = { id: m.id, from: from?.address?.toLowerCase() ?? '', fromName: from?.name || undefined, to, subject: m.subject, date: m.date, seen: false, pdf: pdfs.length > 0 }
        // Un compte Resend peut servir plusieurs domaines : le réglage est celui du domaine destinataire.
        const box = db.mailboxes.find((x) => x.domainId && x.autoPdf && to.some((a) => domainOf(a) === domainOf(x.user)))
        if (box && !db.hiddenSenders.includes(mail.from)) n += savePdfs(box, to, pdfs)
        keep(mail, m.eml)
      }
    } finally {
      pdfToast(b, n)
    }
  }
  let syncing: Promise<unknown> = Promise.resolve()
  /** Un passage à la fois : deux en même temps copieraient les mêmes mails. */
  function sync(b: Mailbox) {
    const run = syncing.then(() => copyNew(b))
    syncing = run.catch(() => {})
    return run
  }
  function stored(domain: string, address?: string): MailMessage[] {
    const mine = (a: string) => (address ? a === address.toLowerCase() : domainOf(a) === domain)
    return db.messages
      .filter((m) => !m.gone && (m.sent ? mine(m.from) : m.to.some(mine)))
      .map(({ id, file, gone, ...m }) => ({ ...m, folder: 'INBOX', spam: false }))
      .sort((x, y) => y.date.localeCompare(x.date))
  }
  function storedMail(uid: number) {
    const m = db.messages.find((x) => x.uid === uid && !x.gone)
    if (!m) throw new Error('Mail introuvable')
    return m
  }
  async function openStored(b: Mailbox, m: StoredMail) {
    const file = m.file && join(mailDir, m.file)
    if (file && existsSync(file)) return PostalMime.parse(readFileSync(file))
    if (m.sent) throw new Error("Copie introuvable : le fichier a été enlevé de l'ordinateur")
    const eml = await download(account(b), m.id)
    m.file = saveEml(m, eml)
    saver.schedule()
    return PostalMime.parse(eml)
  }

  let checking = false
  const refused = new WeakSet<Mailbox>() // accès refusé : plus d'essai automatique, l'hébergeur pourrait bloquer la boîte
  async function checkMail() {
    if (checking) return
    checking = true
    try {
      for (const b of db.mailboxes.filter((x) => (x.domainId || x.autoPdf) && !refused.has(x))) {
        try {
          if (b.pending) await api.checkResend(domainOf(b.user))
          else await (b.domainId ? sync(b) : imapPdfs(b))
        } catch (e) {
          // Panne réseau : on réessaie au prochain passage, rien n'est perdu.
          console.warn(`Mails (${domainOf(b.user)}) : ${msg(e)}`)
          if (isRefusal(msg(e))) {
            refused.add(b)
            toast('error', `Mails de ${domainOf(b.user)} en pause. ${msg(e)}`)
          }
        }
      }
    } finally {
      checking = false
    }
  }
  const mailTimer = setInterval(() => void checkMail(), 5 * 60_000)
  const mailFirst = setTimeout(() => void checkMail(), 10_000)

  function track(p: Profile, ctx: BrowserContext) {
    const watch = (page: Page) =>
      page.on('framenavigated', (f) => {
        if (f.parentFrame() || !alive(p)) return
        try {
          const u = new URL(f.url())
          if (u.protocol !== 'https:' && u.protocol !== 'http:') return
          const d = baseDomain(u.hostname)
          p.lastActivityAt = nowIso()
          if (!p.visitedDomains.includes(d)) {
            p.visitedDomains.push(d)
            if (p.visitedDomains.length > 500) p.visitedDomains.shift()
          }
          push()
        } catch {
          // URL illisible : ignorée.
        }
      })
    ctx.pages().forEach(watch)
    ctx.on('page', watch)
  }

  async function countCookies(p: Profile, ctx?: BrowserContext) {
    const n = (await ctx?.cookies().catch(() => null))?.length
    if (n != null && alive(p)) {
      p.cookies.count = n
      push()
    }
  }

  // ---------- robot (génération à la création, réchauffement) ----------

  async function runPass(id: string, mode: 'accelerated' | 'normal') {
    const p = db.profiles.find((x) => x.id === id)
    if (!p || runtimes.has(id) || p.status !== 'ready') return
    const tether = tethering(p)
    const px = proxyOf(p)
    if ((!tether && !px) || !engine.found || !engine.path) {
      toast('error', `${p.name} : ${!tether && !px ? 'aucun proxy attribué' : 'Google Chrome introuvable'}, cookies non générés.`)
      return
    }
    let sig: string | undefined
    if (tether) {
      const net = await checkConnection('tether')
      if (runtimes.has(id) || !alive(p) || p.status !== 'ready') return
      const busy = tetherBusy(id)
      if (!net.mobile || busy) {
        if (mode === 'accelerated') toast('error', `${p.name} : ${busy ? tetherTaken(busy.name) : NO_TETHER} Cookies non générés.`)
        return
      }
      p.tetherTest = net.r
      sig = net.sig
    }
    const kind = mode === 'accelerated' ? 'generation' : 'warmup'
    const rt: Runtime = { kind, index: -1, abort: new AbortController() }
    let finish = () => {}
    rt.done = new Promise<void>((r) => (finish = r))
    runtimes.set(id, rt)
    p.status = mode === 'accelerated' ? 'generating' : 'warming'
    p.warmup.mode = mode
    push()
    const session: Session = { id: randomUUID(), profileId: id, kind, startedAt: nowIso() }
    try {
      rt.relay = await openRelay(sig ? null : upstream(px!), sig ? netGuard(p, sig) : undefined)
      rt.ctx = await openContext({ executablePath: engine.path, userDataDir: profileDir(id), proxyUrl: rt.relay.url, profile: p, bounds: { x: 40, y: 40, ...windowOf(p) }, robot: true })
      await minimizeWindow(rt.ctx, rt.ctx.pages()[0] ?? (await rt.ctx.newPage())).catch(() => {})
      const site = p.targetSite ? resolveSite(p.targetSite) : null
      const res = await runRobot(rt.ctx, {
        mode, country: p.country, known: p.visitedDomains, cookieTarget: p.cookies.target, signal: rt.abort!.signal,
        target: site ? { domain: site.domain, url: site.startUrl } : undefined,
        onProgress: (n) => {
          p.cookies.count = n
          push()
        },
        log: (m) => console.warn(`[robot ${p.name}] ${m}`),
      })
      // Annulé ou non, la progression est conservée.
      const at = nowIso()
      p.cookies.count = res.cookies
      p.visitedDomains = [...new Set([...p.visitedDomains, ...res.domains])].slice(-500)
      p.warmup = { ...p.warmup, sessions: p.warmup.sessions + 1, lastAt: at, finishedAt: at }
      p.lastActivityAt = at
      db.sessions.push({ ...session, endedAt: at })
      if (mode === 'accelerated' && !rt.abort!.signal.aborted) toast('success', `${p.name} : ${res.cookies} cookies générés`)
    } catch (e) {
      if (!rt.abort!.signal.aborted) {
        console.warn(`[robot ${p.name}]`, e)
        if (!rt.ctx) toast('error', `${p.name} : lancement du robot impossible (${msg(e)})`)
      }
    } finally {
      await rt.ctx?.close().catch(() => {})
      await rt.relay?.close().catch(() => {})
      if (runtimes.get(id) === rt) runtimes.delete(id)
      if (alive(p)) p.status = 'ready'
      push()
      finish()
    }
  }

  /** Annule un passage du robot (< 2 s : fermeture du contexte) en gardant sa progression. */
  async function stopRobot(id: string) {
    const rt = runtimes.get(id)
    if (rt?.kind !== 'warmup' && rt?.kind !== 'generation') return
    rt.abort?.abort()
    await rt.ctx?.close().catch(() => {})
    await rt.done
  }

  /** Chrome sans réseau (export/import) : cookies lus ou écrits, puis fermeture. */
  async function offline<T>(p: Profile, fn: (ctx: BrowserContext) => Promise<T>): Promise<T> {
    const executablePath = assertChrome()
    if (runtimes.has(p.id)) throw new Error("Arrêtez le profil avant de l'exporter")
    const rt: Runtime = { kind: 'transfer', index: -1 }
    runtimes.set(p.id, rt)
    try {
      rt.ctx = await openContext({ executablePath, userDataDir: profileDir(p.id), proxyUrl: BLACKHOLE, profile: p, bounds: { x: 40, y: 40, ...windowOf(p) }, robot: true })
      await minimizeWindow(rt.ctx, rt.ctx.pages()[0] ?? (await rt.ctx.newPage())).catch(() => {})
      return await fn(rt.ctx)
    } finally {
      await rt.ctx?.close().catch(() => {})
      runtimes.delete(p.id)
    }
  }

  const stopScheduler = startScheduler(() => {
    if (!engine.found) return
    // Partage de connexion : seulement si l'ordinateur y semble relié (pas de test réseau chaque minute).
    const sig = networkSignature()
    const onPhone = onIphoneHotspot(sig) || (lastNet?.sig === sig && lastNet.mobile)
    const eligible = db.profiles.filter((p) => (tethering(p) ? onPhone : proxyOf(p)))
    for (const p of pickWarmups(eligible, db.settings.warmup, robotsActive(), (id) => runtimes.has(id))) void runPass(p.id, 'normal')
  })

  // ---------- API ----------

  const api: Core = {
    async getState() {
      if (notice) {
        // Premier appel de l'interface : elle écoute déjà les événements.
        const n = notice
        notice = undefined
        setTimeout(() => toast('error', n), 500)
      }
      return snapshot()
    },

    async createProfile(input) {
      const tether = input.network === 'tethering'
      if (!tether) assertFreeProxy(input.proxyId)
      const px = !tether && input.proxyId ? proxy(input.proxyId) : undefined
      const net = tether ? freshNet() : undefined
      const { screen, workArea } = host.display()
      const p = makeProfile(input, {
        id: randomUUID(), now: new Date(), index: db.profiles.length, seed: uniqueSeed(seeds()), proxyTest: tether ? net : px?.lastTest, engine, screen, workArea,
        noiseDefault: db.settings.noiseDefault,
      })
      if (net) p.tetherTest = net
      db.profiles.push(p)
      push()
      if (input.cookies.generateOnCreate) void runPass(p.id, 'accelerated')
      return structuredClone(p)
    },
    async updateProfile(id, patch) {
      const p = profile(id)
      if (patch.network === 'tethering') p.tetherTest = freshNet() ?? p.tetherTest
      else assertFreeProxy(patch.proxyId, id)
      applyProfilePatch(p, patch, (pid) => (pid ? db.proxies.find((x) => x.id === pid)?.lastTest : undefined))
      push()
      return structuredClone(p)
    },
    async deleteProfile(id) {
      const p = profile(id)
      const rt = runtimes.get(id)
      if (rt) {
        rt.abort?.abort()
        await rt.ctx?.close().catch(() => {})
        await rt.done
      }
      db.profiles = db.profiles.filter((x) => x !== p)
      db.sessions = db.sessions.filter((s) => s.profileId !== id)
      delete leaks[id]
      host.closeToast(id)
      for (const x of [...db.parcels, ...db.mails]) if (x.profileId === id) x.profileId = undefined
      // Corbeille plutôt que suppression définitive : dossier Chrome et documents restent récupérables.
      const dir = join(host.dataDir, 'profiles', id)
      if (existsSync(dir)) await host.trashItem(dir).catch((e) => toast('error', `Dossier du profil laissé en place : ${msg(e)}`))
      push()
    },
    async regenerateFingerprint(id) {
      const p = profile(id)
      redraw(p)
      p.updatedAt = nowIso()
      push()
      return structuredClone(p)
    },
    async launchProfile(id) {
      const p = profile(id)
      const current = runtimes.get(id)
      if (current?.kind === 'manual') {
        await api.focusProfile(id)
        return { launched: true, checks: [] }
      }
      if (current?.kind === 'transfer') throw new Error('Transfert en cours pour ce profil')
      if (current) await stopRobot(id)

      const pre = await preChecks(p)
      if (!pre.ok) return { launched: false, checks: structuredClone(pre.checks) }
      if (runtimes.has(id)) return { launched: true, checks: structuredClone(pre.checks) }
      const busy = tethering(p) && tetherBusy(id)
      if (busy) throw new Error(tetherTaken(busy.name))

      const pos = cascade(p)
      const rt: Runtime = { kind: 'manual', index: pos.index }
      runtimes.set(id, rt)
      let ctx: BrowserContext
      try {
        // Le relais suit ce qui a été vérifié (le profil a pu changer entre-temps) : jamais de sortie directe sans garde.
        if (!pre.px && !pre.sig) throw new Error('aucune connexion vérifiée')
        rt.relay = await openRelay(pre.px ? upstream(pre.px) : null, pre.sig ? netGuard(p, pre.sig) : undefined)
        ctx = rt.ctx = await openContext({ executablePath: assertChrome(), userDataDir: profileDir(id), proxyUrl: rt.relay.url, profile: p, bounds: pos })
      } catch (e) {
        runtimes.delete(id)
        await rt.relay?.close().catch(() => {})
        throw new Error(`Lancement impossible : ${msg(e)}`)
      }
      const session: Session = { id: randomUUID(), profileId: id, kind: 'manual', startedAt: nowIso() }
      db.sessions.push(session)
      Object.assign(p, { status: 'running', lastLaunchedAt: session.startedAt, lastActivityAt: session.startedAt })
      track(p, ctx)
      rt.timer = setInterval(() => void countCookies(p, ctx), 60_000)
      ctx.on('close', () => {
        clearInterval(rt.timer)
        void rt.relay?.close().catch(() => {})
        if (runtimes.get(id) === rt) runtimes.delete(id)
        session.endedAt = nowIso()
        delete leaks[id]
        host.closeToast(id)
        if (alive(p)) Object.assign(p, { status: 'ready', lastActivityAt: session.endedAt })
        push()
      })
      push()
      rt.checked = postLaunch(p, ctx, pre.test, pos)
      return { launched: true, checks: structuredClone(pre.checks) }
    },
    async stopProfile(id) {
      const rt = runtimes.get(id)
      if (rt?.kind !== 'manual') return
      await countCookies(profile(id), rt.ctx)
      await rt.ctx?.close().catch(() => {})
    },
    async focusProfile(id) {
      await runtimes.get(id)?.ctx?.pages()[0]?.bringToFront().catch(() => {})
    },
    async getScore(id) {
      return scoreOf(profile(id))
    },
    async startWarmup(id) {
      const p = profile(id)
      if (!tethering(p) && !proxyOf(p)) throw new Error('Aucun proxy attribué à ce profil')
      assertChrome()
      if (runtimes.has(id)) throw new Error('Profil déjà en cours d’utilisation')
      if (tethering(p)) {
        const busy = tetherBusy(id)
        if (busy) throw new Error(tetherTaken(busy.name))
        if (!(await checkConnection('tether')).mobile) throw new Error(NO_TETHER)
      }
      void runPass(id, 'normal')
    },
    async cancelWarmup(id) {
      await stopRobot(id)
    },
    async applyFix(id, fix) {
      const p = profile(id)
      switch (fix) {
        case 'changeProxy':
          emit({ type: 'open-edit', id })
          return
        case 'testProxy':
          if (tethering(p)) {
            p.tetherTest = (await checkConnection('tether', requiredCountry(p), true)).r
            push()
          } else if (p.proxyId) await testStored(proxy(p.proxyId))
          return
        case 'warmup':
          await api.startWarmup(id)
          return
        case 'alignSettings':
          p.auto = true
          Object.assign(p, autoSettings(p.targetSite, p.fingerprint.seed, sourceOf(p)?.lastTest))
          break
        case 'disableNoise':
          p.fingerprint.noise = false
          break
        case 'regenerateFingerprint':
          redraw(p)
          break
      }
      p.updatedAt = nowIso()
      push()
    },
    async exportProfile(id, opts) {
      const p = profile(id)
      if (runtimes.has(id)) throw new Error("Arrêtez le profil avant de l'exporter")
      const path = await host.saveFile(`${p.name}.${FILE_EXT}`)
      if (!path) return null
      const cookies = await offline(p, (ctx) => ctx.cookies())
      const px = opts.includeProxy ? proxyOf(p) : undefined
      const m: Manifest = {
        format: 'feur-profile', version: 1, exportedAt: nowIso(), app: `${APP_NAME} ${host.version}`,
        profile: {
          name: p.name, color: p.color, targetSite: p.targetSite, presetId: p.presetId, country: p.country, timezone: p.timezone, locale: p.locale,
          languages: p.languages, geolocation: p.geolocation, auto: p.auto, fingerprint: p.fingerprint, visitedDomains: p.visitedDomains,
          createdAt: p.createdAt, cookies: { target: p.cookies.target, count: p.cookies.count }, warmup: { sessions: p.warmup.sessions, lastAt: p.warmup.lastAt },
          identity: p.identity, network: p.network,
        },
        proxy: px && {
          protocol: px.protocol, host: px.host, port: px.port, username: px.username, password: host.unseal(px.passwordEnc), type: px.type, mode: px.mode,
          rotationUrl: px.rotationUrl, label: px.label,
        },
        cookies: cookies as Manifest['cookies'],
        files: readProfileFiles(profileDir(id)),
        documents: listDocs(id).map((d) => ({ name: d.name, data: readFileSync(join(docsDir(id), d.name)).toString('base64') })),
      }
      writeFileSync(path, await encryptManifest(m, opts.password))
      return { path }
    },
    async importProfile(opts) {
      const path = await host.openFile()
      if (!path) return null
      const m = await decryptManifest(readFileSync(path), opts.password)
      const name = db.profiles.some((x) => x.name === m.profile.name) ? `${m.profile.name.slice(0, 30)} (importé)` : m.profile.name
      const seedTaken = seeds().includes(m.profile.fingerprint.seed)
      let proxyId: string | undefined
      if (m.proxy) {
        const mp = m.proxy
        const same = db.proxies.find((x) => x.host === mp.host && x.port === mp.port && (x.username ?? '') === (mp.username ?? ''))
        if (!same) proxyId = addProxyRaw(mp).id
        else if (!owner(same.id)) proxyId = same.id
        else toast('info', 'Le proxy du fichier est déjà utilisé par un autre profil : attribuez-en un.')
      }
      const { cookies: c, warmup: w, ...rest } = m.profile
      const { screen } = host.display()
      const p: Profile = {
        ...rest, id: randomUUID(), name, initials: initialsOf(name), proxyId,
        // L'empreinte reste réelle : système et version de Chrome sont ceux de cette machine.
        fingerprint: { ...rest.fingerprint, seed: seedTaken ? uniqueSeed(seeds()) : rest.fingerprint.seed, noise: db.settings.noiseDefault, os: engine.os, osLabel: engine.osLabel, browserMajor: engine.major ?? 0, screen },
        cookies: { target: c.target, count: c.count, generateOnCreate: false },
        warmup: { enabled: true, sessions: w.sessions, lastAt: w.lastAt },
        status: 'ready', updatedAt: nowIso(),
      }
      writeProfileFiles(profileDir(p.id), m.files)
      for (const d of m.documents ?? []) writeDoc(p.id, d.name, (dest) => writeFileSync(dest, Buffer.from(d.data, 'base64')))
      db.profiles.push(p)
      push()
      try {
        await offline(p, (ctx) => ctx.addCookies(m.cookies as Parameters<BrowserContext['addCookies']>[0]))
      } catch (e) {
        toast('error', `Cookies non restaurés : ${msg(e)}`)
      }
      if (seedTaken) toast('info', 'Empreinte régénérée')
      return structuredClone(p)
    },

    async addProxy(input) {
      const x = addProxyRaw(input)
      push()
      return pub(x)
    },
    async updateProxy(id, input) {
      const x = proxy(id)
      const moved = x.protocol !== input.protocol || x.host !== input.host || x.port !== input.port || (x.username ?? '') !== (input.username ?? '') || !!input.password
      Object.assign(x, {
        protocol: input.protocol, host: input.host, port: input.port, username: input.username || undefined, type: input.type, mode: input.mode,
        rotationUrl: input.rotationUrl || undefined, label: input.label || undefined,
      })
      if (!x.username) x.passwordEnc = undefined
      else if (input.password) x.passwordEnc = host.seal(input.password)
      // Autre point d'accès : l'ancien test ne vaut plus.
      if (moved) x.lastTest = undefined
      push()
      return pub(x)
    },
    async deleteProxy(id) {
      proxy(id)
      const o = owner(id)
      if (o && runtimes.has(o.id)) throw new Error("Arrêtez d'abord le profil qui utilise ce proxy")
      db.proxies = db.proxies.filter((x) => x.id !== id)
      for (const p of db.profiles) if (p.proxyId === id) p.proxyId = undefined
      push()
    },
    async importProxies(text, defaults) {
      const { items, errors } = parseProxyList(text)
      const ids: string[] = []
      for (const it of items) {
        const input = ProxyInputZ.safeParse({ ...defaults, ...it, protocol: it.protocol ?? defaults.protocol })
        if (input.success) ids.push(addProxyRaw(input.data).id)
        else errors.push({ line: it.line, reason: 'Hôte invalide' })
      }
      push()
      return { added: ids.length, ids, errors }
    },
    async testProxy(id) {
      return testStored(proxy(id))
    },
    async testProxyDraft(input) {
      return test({ protocol: input.protocol, host: input.host, port: input.port, username: input.username, password: input.password }, input.type, 'draft')
    },
    async rotateProxyIp(id) {
      const x = proxy(id)
      if (!x.rotationUrl) throw new Error('Aucune URL de rotation pour ce proxy')
      let status: number
      try {
        const res = await fetch(x.rotationUrl, { signal: AbortSignal.timeout(15_000) })
        await res.arrayBuffer()
        status = res.status
      } catch (e) {
        throw new Error(`Rotation impossible : ${msg(e)}`)
      }
      if (status >= 400) throw new Error(`Rotation refusée par le fournisseur (HTTP ${status})`)
      await sleep(1500)
      return testStored(x)
    },

    resolveSite: async (input) => resolveSite(input),

    async createGroup(name) {
      const g: Group = { id: randomUUID(), name: name.trim(), color: colorForIndex(db.groups.length), createdAt: nowIso() }
      db.groups.push(g)
      push()
      return structuredClone(g)
    },
    async updateGroup(id, patch) {
      const g = db.groups.find((x) => x.id === id)
      if (!g) throw new Error('Groupe introuvable')
      if (patch.name) g.name = patch.name.trim()
      if (patch.color) g.color = patch.color
      push()
      return structuredClone(g)
    },
    async deleteGroup(id) {
      db.groups = db.groups.filter((g) => g.id !== id)
      for (const p of db.profiles) if (p.groupId === id) p.groupId = undefined
      push()
    },
    async updateSettings(patch) {
      Object.assign(db.settings, patch)
      if ('chromePath' in patch) engine = detectChrome(db.settings.chromePath)
      push()
      return structuredClone(db.settings)
    },
    async redetectChrome() {
      engine = detectChrome(db.settings.chromePath)
      push()
      return engine
    },
    async chooseChromePath() {
      const path = await host.chooseChrome()
      if (!path) return null
      const info = detectChrome(path)
      if (info.found) {
        db.settings.chromePath = path
        engine = info
        push()
      }
      return info
    },
    async openDataFolder() {
      host.openPath(host.dataDir)
    },
    async openExternal(url) {
      host.openUrl(url)
    },
    async getDashboard() {
      return computeDashboard(db.profiles, db.sessions, running())
    },
    async showProfileMenu(id) {
      const rt = runtimes.get(id)
      const later = (f: () => Promise<unknown>) => () => void f().catch((e) => toast('error', msg(e)))
      host.popupMenu([
        { label: 'Score de confiance', click: () => emit({ type: 'open-score', id }) },
        { label: 'Modifier', click: () => emit({ type: 'open-edit', id }) },
        { label: 'Fiche et documents', click: () => emit({ type: 'open-sheet', id }) },
        { label: 'Réchauffer maintenant', enabled: !rt, click: later(() => api.startWarmup(id)) },
        { label: rt?.kind === 'warmup' || rt?.kind === 'generation' ? 'Arrêter le robot' : 'Arrêter', enabled: !!rt && rt.kind !== 'transfer', click: later(() => (rt?.kind === 'manual' ? api.stopProfile(id) : stopRobot(id))) },
        { label: "Régénérer l'empreinte", enabled: rt?.kind !== 'manual', click: later(() => api.regenerateFingerprint(id)) },
        { separator: true },
        { label: 'Exporter…', enabled: !rt, click: () => emit({ type: 'open-export', id }) },
        { label: 'Supprimer…', click: () => emit({ type: 'ask-delete', id }) },
      ])
    },

    async listDocuments(id) {
      profile(id)
      return listDocs(id)
    },
    async addDocuments(id) {
      profile(id)
      for (const src of await host.openFiles()) writeDoc(id, basename(src), (dest) => copyFileSync(src, dest, fsConstants.COPYFILE_EXCL))
      return listDocs(id)
    },
    async openDocument(id, name) {
      profile(id)
      const path = docPath(id, name)
      if (!existsSync(path)) throw new Error('Document introuvable')
      host.openPath(path)
    },
    async trashDocument(id, name) {
      profile(id)
      const path = docPath(id, name)
      if (existsSync(path)) await host.trashItem(path)
      return listDocs(id)
    },
    async openDocumentsFolder(id) {
      profile(id)
      mkdirSync(docsDir(id), { recursive: true })
      host.openPath(docsDir(id))
    },
    async openInProfile(id, url) {
      let rt = runtimes.get(id)
      if (rt && rt.kind !== 'manual') throw new Error('Profil occupé (robot ou transfert en cours) : réessayez plus tard')
      if (!rt) {
        const r = await api.launchProfile(id)
        const failed = r.checks.find((c) => c.status === 'fail')
        if (!r.launched) throw new Error(`Lancement impossible : ${failed ? `${failed.label} — ${failed.value}` : 'contrôle en échec'}`)
        rt = runtimes.get(id)
      }
      // Même règle que pour le site cible : rien ne s'ouvre si les contrôles après lancement ont trouvé une fuite.
      if (!rt?.ctx || !(await rt.checked)) throw new Error('Fuite détectée sur ce profil : page non ouverte')
      const page = await rt.ctx.newPage()
      await page.goto(url, { waitUntil: 'commit' })
      await page.bringToFront()
    },
    async addParcels(input) {
      if (input.profileId) profile(input.profileId)
      const numbers = parseTrackingNumbers(input.numbers).filter((n) => !db.parcels.some((x) => x.number === n))
      if (!numbers.length) throw new Error('Aucun nouveau numéro de suivi (déjà suivi ou non reconnu)')
      const createdAt = nowIso()
      for (const n of numbers)
        db.parcels.push({ id: randomUUID(), carrier: input.carrier === 'auto' ? detectCarrier(n) : input.carrier, number: n, profileId: input.profileId, note: input.note || undefined, createdAt })
      push()
      return numbers.length
    },
    async deleteParcel(id) {
      db.parcels = db.parcels.filter((x) => x.id !== id)
      push()
    },
    async testConnection() {
      return (await checkConnection('tether', undefined, true)).r
    },
    async openSheetWindow(id) {
      host.openSheetWindow(id, profile(id).name)
    },
    async addMails(input) {
      if (input.profileId) profile(input.profileId)
      const emails = newMails(input, db.mails, db.profiles)
      for (const email of emails) db.mails.push({ id: randomUUID(), email, profileId: input.profileId, note: input.note || undefined, createdAt: nowIso() })
      push()
      return emails.length
    },
    async updateMail(id, patch) {
      const m = db.mails.find((x) => x.id === id)
      if (!m) throw new Error('Mail introuvable')
      if (patch.profileId) profile(patch.profileId)
      if (patch.profileId !== undefined) m.profileId = patch.profileId ?? undefined
      if (patch.note !== undefined) m.note = patch.note || undefined
      push()
    },
    async deleteMail(id) {
      db.mails = db.mails.filter((m) => m.id !== id)
      push()
    },
    async openMail(id) {
      const m = db.mails.find((x) => x.id === id)
      const p = db.profiles.find((x) => x.id === (m ? m.profileId : id))
      const email = m?.email ?? p?.identity?.email
      if (!email) throw new Error('Mail introuvable')
      const domain = email.split('@')[1].toLowerCase()
      let url = webmailOf(domain)
      if (!url) {
        const mx = await host.resolveMx(domain).catch(() => {
          throw new Error(`Aucun serveur mail trouvé pour « ${domain} » (domaine ou connexion à vérifier)`)
        })
        // Adresse « attrape-tout » : une seule boîte pour tout le domaine, donc une seule fenêtre et une seule connexion.
        if (mx.some((x) => /\.ionos\.[a-z.]+$/i.test(x.exchange))) return host.openMailWindow(domain, domain, IONOS_URL)
        // shortcut: tout autre hébergeur ouvre Outlook, à compléter si un domaine passe ailleurs.
        url = OUTLOOK_URL
      }
      if (p) return api.openInProfile(p.id, url)
      host.openMailWindow(m!.id, email, url)
    },

    async connectResend(domain, key) {
      const passwordEnc = key ? host.seal(key) : db.mailboxes.find((x) => x.domainId)?.passwordEnc
      if (!passwordEnc) throw new Error('Collez votre clé Resend')
      const old = boxOf(domain)
      const b: Mailbox = { user: `*@${domain}`, passwordEnc, autoPdf: old?.autoPdf ?? false, pending: true }
      b.domainId = await registerDomain(account(b), domain)
      if (old?.domainId === b.domainId) {
        // Même compte, nouvelle clé : elle vaut aussi pour ses autres domaines.
        b.pending = old.pending
        for (const x of db.mailboxes.filter((x) => x.passwordEnc === old.passwordEnc)) {
          x.passwordEnc = passwordEnc
          refused.delete(x)
        }
      }
      db.mailboxes = [...db.mailboxes.filter((x) => domainOf(x.user) !== domain), b]
      push()
    },
    async checkResend(domain, verify) {
      const b = boxOf(domain)
      if (!b?.domainId) throw new Error('Boîte mail non connectée')
      const s = await domainSetup(account(b), b.domainId, domain, verify)
      const ours = s.records.find((r) => r.type === 'MX' && r.name === '@')
      const mx = await host.resolveMx(domain, true).catch(() => [])
      // Un ancien serveur mail aussi prioritaire que celui de Resend garderait une partie des mails.
      const oldMx = mx.filter((x) => x.exchange.toLowerCase() !== ours?.value.replace(/\.$/, '').toLowerCase() && x.priority <= (ours?.priority ?? 10)).map((x) => x.exchange)
      const ready = s.ready && !oldMx.length
      if (ready && b.pending && boxOf(domain) === b) {
        b.pending = undefined
        db.settings.mailDomain = domain
        push()
        toast('success', `${domain} est prêt : ses adresses reçoivent et envoient des mails`)
      }
      return { ...s, ready, oldMx }
    },
    async sendMail(domain, draft) {
      const b = mailbox(domain)
      if (!b.domainId) throw new Error("L'envoi demande un domaine relié à Resend")
      if (domainOf(draft.from) !== domain) throw new Error(`L'expéditeur doit être une adresse @${domain}`)
      const { from, to, subject, text } = draft
      const origin = draft.reply && (await openStored(b, storedMail(draft.reply.uid)).catch(() => undefined))
      const thread = `${origin?.references ?? ''} ${origin?.messageId ?? ''}`.match(/<[^<>\s]+>/g)?.slice(-20)
      const headers = thread && { 'In-Reply-To': thread.at(-1)!, References: thread.join(' ') }
      // Même brouillon, même texte : un nouvel essai après une coupure n'envoie pas deux fois.
      const id = await send(account(b), { from, to, subject, text, headers }, createHash('sha256').update(JSON.stringify(draft)).digest('hex'))
      if (db.messages.some((m) => m.id === id)) return
      const date = nowIso()
      keep({ id, from, to, subject, date, seen: true, pdf: false, sent: true }, toEml({ from, to, subject, date, body: text }))
    },
    copyMailboxPassword: async (domain) => host.copyText(secretOf(mailbox(domain))),
    async connectMailbox({ user, password }) {
      const domain = domainOf(user)
      const old = boxOf(domain)
      const b: Mailbox = { user, passwordEnc: host.seal(password), autoPdf: old?.autoPdf ?? false, cursor: old?.user === user ? old.cursor : undefined }
      await withImap(login(b), async () => {})
      db.mailboxes = [...db.mailboxes.filter((x) => domainOf(x.user) !== domain), b]
      db.settings.mailDomain = domain
      push()
    },
    async disconnectMailbox(domain) {
      db.mailboxes = db.mailboxes.filter((x) => domainOf(x.user) !== domain)
      push()
    },
    async setAutoPdf(domain, on) {
      const b = mailbox(domain)
      // Repère posé à l'activation : seuls les mails suivants comptent.
      if (on && !b.autoPdf && b.domainId) await sync(b)
      else if (on && !b.autoPdf) await withImap(login(b), (c) => collectNewPdfs(c, undefined, () => {}, (cur) => { b.cursor = cur }))
      b.autoPdf = on
      push()
    },
    async listMessages(domain, address) {
      const b = mailbox(domain)
      const shown = (all: MailMessage[]) => all.filter((m) => !db.hiddenSenders.includes(m.from)).slice(0, 200)
      if (!b.domainId) {
        const list = shown(await withImap(login(b), (c) => listMessages(c, address)))
        refused.delete(b)
        return { list }
      }
      try {
        await sync(b)
        refused.delete(b)
        return { list: shown(stored(domain, address)) }
      } catch (e) {
        return { list: shown(stored(domain, address)), error: msg(e) } // hors connexion, les mails déjà copiés restent lisibles
      }
    },
    async readMessage(domain, ref) {
      const b = mailbox(domain)
      if (!b.domainId) return withImap(login(b), (c) => readMessage(c, ref))
      const m = storedMail(ref.uid)
      const content = contentOf(await openStored(b, m))
      m.seen = true
      saver.schedule()
      return content
    },
    async mailAction(domain, action, refs) {
      const b = mailbox(domain)
      let n = refs.length
      if (b.domainId) {
        if (action === 'pdf') n = 0
        for (const m of refs.map((r) => storedMail(r.uid))) {
          if (action === 'seen') m.seen = true
          else if (action === 'pdf') n += savePdfs(b, m.to, pdfsIn(await openStored(b, m)))
          else {
            // L'entrée reste, pour ne pas recopier le mail depuis Resend.
            if (m.file && existsSync(join(mailDir, m.file))) await host.trashItem(join(mailDir, m.file))
            m.gone = true
          }
          saver.schedule()
        }
        return n
      }
      await withImap(login(b), async (c) => {
        if (action === 'seen') return markSeen(c, refs)
        if (action === 'trash') return trash(c, refs)
        n = 0
        await collectPdfs(c, refs, (to, _from, pdfs) => {
          n += savePdfs(b, to, pdfs)
        })
      })
      return n
    },
    async hideSender(address, hidden) {
      db.hiddenSenders = [...db.hiddenSenders.filter((x) => x !== address), ...(hidden ? [address] : [])]
      push()
    },
    openWebmail: async (domain) => host.openMailWindow(domain, domain, IONOS_URL),
    async openMailPdfFolder() {
      mkdirSync(mailPdfDir, { recursive: true })
      host.openPath(mailPdfDir)
    },

    checkMail,
    async shutdown() {
      clearInterval(mailTimer)
      clearTimeout(mailFirst)
      stopScheduler()
      for (const rt of runtimes.values()) rt.abort?.abort()
      await Promise.race([Promise.all([...runtimes.values()].map((rt) => rt.ctx?.close().catch(() => {}))), sleep(5000)])
      clearTimeout(pushTimer)
      saver.flush()
    },
  }
  return api
}
