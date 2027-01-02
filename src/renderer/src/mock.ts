// API simulée du mode démo web (`npm run dev:web`). Jamais incluse dans le build Electron (__WEB_DEMO__ = false).
// Elle implémente exactement l'interface Api en mémoire, avec les données et le rythme de la vidéo (PROMPT.md §7.13, §20.2).
import type {
  Api, AppEvent, AppState, CardColor, CountryCode, EngineInfo, Group, Identity, LaunchCheck, LiveLeak, MailAccount, MailMessage, MailRef, Parcel, Profile, ProfileDocument,
  Proxy, ProxyInput, ProxyMode, ProxyTestResult, ProxyTestStep, ProxyType, PublicProxy, Session, Settings,
} from '../../shared/types'
import { DEFAULT_SETTINGS, DNSBL_ZONES } from '../../shared/constants'
import { COUNTRIES, countryName } from '../../shared/countries'
import { PROXY_TYPE_TILE, colorForIndex, detectCarrier, initialsOf, newMails, parseTrackingNumbers, proxyLocation, webmailOf } from '../../shared/derive'
import { fmtMs } from '../../shared/format'
import { resolveSite } from '../../shared/presets'
import { applyProfilePatch, autoSettings, expectedChecks, makeProfile, pickWindow, tetherSource } from '../../shared/profile'
import { parseProxyList } from '../../shared/proxyparse'
import { uniqueSeed } from '../../shared/random'
import { MailDraftZ, MailInputZ, ResendKeyZ } from '../../shared/schemas'
import { computeScore } from '../../shared/score'
import { computeDashboard } from '../../shared/stats'

const DAY = 86_400_000
const HOUR = 3_600_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const nowIso = () => new Date().toISOString()
const domains = (n: number) => Array.from({ length: n }, (_, i) => `site${i + 1}.example`)

type MockProxy = Proxy & { password?: string }

// Valeurs d'affichage de démo (ASN / FAI publics), IP de sortie dans les plages de documentation RFC 5737.
const ISP: Record<string, [string, string]> = {
  Paris: ['AS3215', 'Orange S.A.'], Berlin: ['AS3320', 'Deutsche Telekom AG'], Dallas: ['AS21928', 'T-Mobile USA'],
  Londres: ['AS5089', 'Virgin Media'], Milan: ['AS3269', 'Telecom Italia'], Madrid: ['AS12430', 'Vodafone España'],
  Rome: ['AS3269', 'Telecom Italia'], Amsterdam: ['AS1136', 'KPN B.V.'], Manchester: ['AS2856', 'British Telecommunications'],
  Stockholm: ['AS3301', 'Telia Company'], Zurich: ['AS3303', 'Swisscom'],
}

// id, type, mode, ville, pays, IP de sortie, latence, signalé comme proxy, fuseau (si différent du pays)
const PROXY_SEED: [string, ProxyType, ProxyMode, string, CountryCode, string, number, boolean, string?][] = [
  ['px-bf', 'residential', 'static', 'Paris', 'FR', '192.0.2.24', 72, true],
  ['px-cu', 'mobile', 'rotating', 'Dallas', 'US', '198.51.100.71', 210, false, 'America/Chicago'],
  ['px-md', 'residential', 'static', 'Berlin', 'DE', '192.0.2.88', 62, false],
  ['px-au', 'isp', 'static', 'Londres', 'GB', '198.51.100.19', 95, false],
  ['px-ri', 'residential', 'static', 'Milan', 'IT', '192.0.2.140', 180, false],
  ['px-pe', 'mobile', 'static', 'Madrid', 'ES', '198.51.100.203', 240, true],
  ['px-f1', 'residential', 'static', 'Paris', 'FR', '203.0.113.7', 84, true],
  ['px-f2', 'residential', 'static', 'Berlin', 'DE', '203.0.113.31', 91, false],
  ['px-f3', 'mobile', 'rotating', 'Dallas', 'US', '203.0.113.58', 196, false, 'America/Chicago'],
  ['px-f4', 'residential', 'static', 'Rome', 'IT', '203.0.113.77', 132, false],
  ['px-f5', 'residential', 'static', 'Amsterdam', 'NL', '203.0.113.102', 70, false],
  ['px-f6', 'isp', 'static', 'Manchester', 'GB', '203.0.113.129', 88, false],
  ['px-f7', 'residential', 'static', 'Stockholm', 'SE', '203.0.113.164', 118, false],
  ['px-f8', 'mobile', 'static', 'Zurich', 'CH', '203.0.113.201', 143, false],
]

// id, nom, teinte, OS, écran, proxy, site, cookies, domaines, âge (j), sessions, groupe, dernière activité (ms)
const PROFILE_SEED: [string, string, CardColor, string, [number, number], string, string | undefined, number, number, number, number, string | undefined, number][] = [
  ['bf', 'Boutique FR 01', 'blue', 'Windows 11', [1920, 1080], 'px-bf', 'vinted.fr', 210, 30, 6, 3, 'g-ecom', 5 * 60_000],
  ['cu', 'Compte US 02', 'violet', 'Windows 10', [1536, 864], 'px-cu', 'amazon.com', 240, 30, 7, 3, 'g-ecom', 3 * HOUR],
  ['md', 'Marketplace DE', 'green', 'Windows 11', [2560, 1440], 'px-md', 'amazon.de', 150, 18, 2, 2, 'g-ecom', 20 * 60_000],
  ['au', 'Ads UK 03', 'amber', 'Windows 11', [1366, 768], 'px-au', undefined, 210, 24, 6, 3, 'g-ads', 26 * HOUR],
  ['ri', 'Revente IT', 'pink', 'Windows 10', [1920, 1200], 'px-ri', 'vinted.it', 180, 24, 3, 3, 'g-ecom', 7 * HOUR],
  ['pe', 'Perso ES 01', 'cyan', 'Windows 11', [1680, 1050], 'px-pe', undefined, 210, 30, 4, 3, undefined, 2 * DAY],
]

// Fiches de démo : noms fictifs, domaine .example réservé, numéro de la plage fictive.
const IDENTITY_SEED: Record<string, Identity> = {
  bf: { firstName: 'Camille', lastName: 'Exemple', birthDate: '1994-03-12', birthPlace: 'Lyon', address: "12 rue de l'Exemple, 75011 Paris", email: 'camille.exemple@outlook.example', phone: '+33 1 99 00 12 34' },
  cu: { firstName: 'Alex', lastName: 'Demo', email: 'alex.demo@outlook.example' },
}

function testResult(type: ProxyType, city: string, country: CountryCode, ip: string, latencyMs: number, flagged: boolean, tz?: string, at = nowIso()): ProxyTestResult {
  const c = COUNTRIES[country]
  const [asn, isp] = ISP[city] ?? ['AS64500', 'Opérateur de démo']
  const dc = type === 'datacenter'
  const fraudScore = dc ? 88 : ((Number(ip.split('.').at(-1)) * 7) % 40) + (flagged ? 30 : 0)
  return {
    at, ok: true, health: dc ? 'risky' : 'healthy', latencyMs, exitIp: ip, country, countryName: c.name, city,
    timezone: tz ?? c.tz, lat: c.capital[0], lon: c.capital[1], asn, isp, detectedType: type, flaggedAsProxy: flagged,
    blacklists: DNSBL_ZONES.map((zone) => ({ zone, listed: false })), fraudScore,
    reasons: dc ? ['IP de datacenter : facilement repérée par les sites.'] : [],
  }
}

const randIp = () => `203.0.113.${10 + Math.floor(Math.random() * 240)}`

export function createMockApi(): Api {
  const now = Date.now()
  const engine: EngineInfo = {
    found: true, version: '150.0.7737.62', major: 150, os: 'windows', osLabel: 'Windows 11',
    path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  }
  const settings: Settings = { ...structuredClone(DEFAULT_SETTINGS), mailDomain: 'mondomaine.example' }
  const stateSubs = new Set<(s: AppState) => void>()
  const eventSubs = new Set<(e: AppEvent) => void>()
  const scripted = new Map<string, number>()
  const running: string[] = ['bf', 'md']
  const leaks: Record<string, LiveLeak> = {}

  const proxies: MockProxy[] = PROXY_SEED.map(([id, type, mode, city, country, ip, ms, flagged, tz], i) => ({
    id, protocol: 'socks5', host: `${country.toLowerCase()}${i + 1}.proxy.example`, port: 1080, username: 'demo', password: 'demo',
    type, mode, label: city, lastTest: testResult(type, city, country, ip, ms, flagged, tz, new Date(now - 2 * HOUR).toISOString()),
    ipHistory: [3 * DAY, DAY, 2 * HOUR].map((ago) => ({ ip, at: new Date(now - ago).toISOString() })),
    rotationUrl: mode === 'rotating' ? 'https://rotation.proxy.example/next' : undefined,
    createdAt: new Date(now - 9 * DAY).toISOString(),
  }))
  const groups: Group[] = [
    { id: 'g-ecom', name: 'E-commerce', color: 'blue', createdAt: new Date(now - 10 * DAY).toISOString() },
    { id: 'g-ads', name: 'Publicité', color: 'amber', createdAt: new Date(now - 10 * DAY).toISOString() },
  ]

  const proxyById = (id?: string) => (id ? proxies.find((x) => x.id === id) : undefined)
  const owner = (proxyId: string) => profiles.find((p) => p.proxyId === proxyId)
  const seeds = () => profiles.map((p) => p.fingerprint.seed)
  const redraw = (p: Profile) => {
    p.fingerprint.seed = uniqueSeed(seeds())
    p.fingerprint.window = pickWindow(p.fingerprint.seed, { width: 1920, height: 1040 })
  }

  const profiles: Profile[] = []
  for (const [id, name, color, osLabel, [sw, sh], proxyId, site, cookies, nDomains, days, sessions, groupId, ago] of PROFILE_SEED) {
    const seed = uniqueSeed(seeds())
    const test = proxyById(proxyId)?.lastTest
    const resolved = site ? resolveSite(site) : null
    const created = new Date(now - days * DAY - HOUR).toISOString()
    const auto = autoSettings(resolved?.domain, seed, test)
    profiles.push({
      id, name, initials: initialsOf(name), color, groupId, identity: IDENTITY_SEED[id],
      targetSite: resolved?.domain, presetId: resolved?.presetId, proxyId, ...auto, auto: true,
      fingerprint: {
        seed, noise: false, os: 'windows', osLabel, browserMajor: 150, screen: { width: sw, height: sh },
        window: pickWindow(seed, { width: sw, height: sh - 40 }),
      },
      cookies: { target: 300, count: cookies, generateOnCreate: true },
      warmup: { enabled: true, sessions, lastAt: new Date(now - ago).toISOString(), mode: 'normal', finishedAt: created },
      visitedDomains: domains(nDomains),
      status: 'ready',
      lastLeakCheck: { at: new Date(now - ago).toISOString(), exitIp: test?.exitIp, webrtcLeak: false, timezoneSeen: auto.timezone, languageSeen: auto.locale, webdriver: false },
      createdAt: created, updatedAt: new Date(now - ago).toISOString(), lastLaunchedAt: new Date(now - ago).toISOString(), lastActivityAt: new Date(now - ago).toISOString(),
    })
  }

  const docs: Record<string, ProfileDocument[]> = {
    bf: [
      { name: 'facture-mars.pdf', size: 184_320, addedAt: new Date(now - 2 * DAY).toISOString() },
      { name: 'capture-commande.jpg', size: 912_384, addedAt: new Date(now - 5 * DAY).toISOString() },
    ],
  }
  const parcels: Parcel[] = [
    { id: 'pc-1', carrier: 'ups', number: '1Z999AA10123456784', profileId: 'cu', note: 'Commande Amazon', createdAt: new Date(now - DAY).toISOString() },
    { id: 'pc-2', carrier: 'dhl', number: '1234567890', profileId: 'bf', note: 'Retour', createdAt: new Date(now - 3 * HOUR).toISOString() },
  ]
  const own = (name: string, h: number, profileId?: string, note?: string): MailAccount => ({ id: `ml-${name}`, email: `${name}@mondomaine.example`, profileId, note, createdAt: new Date(now - h * HOUR).toISOString() })
  const mails: MailAccount[] = [
    own('arthur.dupont', 90, 'bf', 'Boutique'), own('carotte22', 80), own('marie.durand', 70, 'cu'), own('livraisons', 60, undefined, 'Colis'),
    { id: 'ml-1', email: 'contact.demo@outlook.example', note: 'Boîte commune', createdAt: new Date(now - 2 * DAY).toISOString() },
  ]
  const mailboxes: AppState['mailboxes'] = [{ user: '*@mondomaine.example', domain: 'mondomaine.example', autoPdf: false, resend: true }]
  const hiddenSenders: string[] = []
  // [heures, expéditeur, adresse, destinataire, objet, PDF, lu, spam]
  const demoMails: [number, string, string, string, string, boolean?, boolean?, boolean?][] = [
    [0.2, 'Atelier Cassis', 'compte@ateliercassis.example', 'arthur.dupont', 'Votre code de vérification : 418 203'],
    [1.5, 'Transport Express', 'suivi@transport.example', 'livraisons', 'Votre colis arrive demain entre 9 h et 13 h'],
    [3, 'Librairie du Port', 'commandes@librairieduport.example', 'marie.durand', 'Facture n° 2048', true],
    [6, 'Atelier Cassis', 'commandes@ateliercassis.example', 'arthur.dupont', 'Commande confirmée : 2 articles', true, true],
    [20, 'Studio Lagune', 'bonjour@lagune.example', 'carotte22', 'Bienvenue chez Lagune', false, true],
    [27, 'Gagnez un téléphone', 'promo@offres.example', 'carotte22', 'Vous avez été tiré au sort', false, false, true],
    [31, 'Transport Express', 'suivi@transport.example', 'livraisons', 'Colis expédié', false, true],
    [50, 'Librairie du Port', 'commandes@librairieduport.example', 'marie.durand', 'Votre commande est prête', false, true],
    [55, 'Studio Lagune', 'factures@lagune.example', 'carotte22', 'Reçu de paiement de décembre', true, true],
    [74, '', 'inconnu@exemple.example', 'contact', 'Demande de renseignements', false, true],
    [98, 'Atelier Cassis', 'newsletter@ateliercassis.example', 'arthur.dupont', 'Les nouveautés de la semaine', false, true],
    [120, 'Transport Express', 'suivi@transport.example', 'arthur.dupont', 'Preuve de livraison', true, true],
    [170, 'Librairie du Port', 'newsletter@librairieduport.example', 'marie.durand', 'Nos coups de cœur de l’hiver', false, true],
    [400, 'Studio Lagune', 'bonjour@lagune.example', 'carotte22', 'Conditions générales mises à jour', false, true],
  ]
  const sentText = new Map<number, string>() // textes des mails envoyés
  let dnsChecks = 0
  let inbox: MailMessage[] = demoMails.map(([h, fromName, from, to, subject, pdf = false, seen = false, spam = false], i) => ({
    folder: spam ? 'Spam' : 'INBOX', uid: i + 1, spam, seen, pdf, from, fromName: fromName || undefined, to: [`${to}@mondomaine.example`], subject, date: new Date(now - h * HOUR).toISOString(),
  }))
  const inRefs = (refs: MailRef[]) => (m: MailMessage) => refs.some((r) => r.uid === m.uid && r.folder === m.folder)
  // Partage de connexion simulé : toujours une IP mobile (Orange, Paris).
  let lastTether: ProxyTestResult | undefined
  const phoneResult = () => testResult('mobile', 'Paris', 'FR', randIp(), 40 + Math.floor(Math.random() * 60), false)

  // Sessions des 7 derniers jours : 21, 26, 23, 31, 29, 36, 42 (aujourd'hui en dernier).
  const sessions: Session[] = []
  const today = new Date(now)
  ;[21, 26, 23, 31, 29, 36, 42].forEach((n, k) => {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - k)).getTime()
    const span = k === 6 ? Math.max(60_000, now - start) : DAY
    for (let i = 0; i < n; i++) {
      const at = start + Math.floor(((i + 0.5) / n) * span)
      sessions.push({
        id: `s${k}-${i}`, profileId: PROFILE_SEED[(i + k) % PROFILE_SEED.length]![0], kind: i % 3 ? 'warmup' : 'manual',
        startedAt: new Date(at).toISOString(), endedAt: new Date(at + 8 * 60_000).toISOString(),
      })
    }
  })

  const leakSteps = (p: Profile, status: 'pending' | 'ok'): LiveLeak['steps'] => [
    { key: 'ip', label: 'Adresse IP', value: proxyLocation((tetherSource(p) ?? proxyById(p.proxyId))?.lastTest), status },
    { key: 'timezone', label: 'Fuseau', value: p.timezone, status },
    { key: 'language', label: 'Langue', value: p.locale, status },
    { key: 'webrtc', label: 'WebRTC', value: 'protégé', status },
    { key: 'fingerprint', label: 'Empreinte', value: 'propre au profil', status },
  ]
  for (const id of running) {
    const p = profiles.find((x) => x.id === id)
    if (p) leaks[id] = { steps: leakSteps(p, 'ok'), done: true, ok: true }
  }

  // ---------- état ----------

  const scoreOf = (p: Profile) =>
    scripted.get(p.id) ??
    computeScore(p, tetherSource(p) ?? proxyById(p.proxyId), {
      seedUnique: profiles.filter((x) => x.fingerprint.seed === p.fingerprint.seed).length === 1,
      proxyShared: false,
      installedMajor: engine.major,
    }).total

  const pub = (p: MockProxy): PublicProxy => {
    const { password, passwordEnc: _enc, ...rest } = p
    return { ...rest, hasPassword: !!password, assignedProfileId: owner(p.id)?.id }
  }

  function snapshot(): AppState {
    for (const p of profiles) p.score = scoreOf(p)
    return structuredClone({
      profiles, proxies: proxies.map(pub), groups, settings, running, parcels, mails, mailboxes, hiddenSenders, engine,
      leaks, dataDir: 'C:\\Users\\demo\\AppData\\Roaming\\Feur AntiDetect', version: '1.0.0',
    })
  }

  let pushTimer: ReturnType<typeof setTimeout> | undefined
  function push() {
    if (pushTimer) return
    pushTimer = setTimeout(() => {
      pushTimer = undefined
      const s = snapshot()
      stateSubs.forEach((f) => f(s))
    }, 30)
  }
  const emit = (e: AppEvent) => eventSubs.forEach((f) => f(e))
  const toast = (level: 'success' | 'info' | 'error', message: string) => emit({ type: 'toast', level, message })

  const mustProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id)
    if (!p) throw new Error('Profil introuvable')
    return p
  }
  const mustProxy = (id: string) => {
    const p = proxyById(id)
    if (!p) throw new Error('Proxy introuvable')
    return p
  }
  const realign = (p: Profile) => Object.assign(p, autoSettings(p.targetSite, p.fingerprint.seed, (tetherSource(p) ?? proxyById(p.proxyId))?.lastTest))

  // ---------- simulations ----------

  async function simulateTest(eventId: string, r: ProxyTestResult): Promise<ProxyTestResult> {
    const verified = r.blacklists.filter((b) => b.listed !== null)
    const steps: [ProxyTestStep, string][] = r.ok
      ? [
          ['geo', proxyLocation(r)],
          ['type', r.detectedType ? PROXY_TYPE_TILE[r.detectedType] : '—'],
          ['latency', fmtMs(r.latencyMs)],
          ['blacklists', `${verified.filter((b) => b.listed).length} / ${verified.length}`],
          ['fraud', r.fraudScore != null ? `${r.fraudScore} / 100` : 'sans clé'],
        ]
      : []
    for (const [step, value] of steps) {
      emit({ type: 'proxy-test-step', proxyId: eventId, step, status: 'running' })
      await sleep(350)
      emit({ type: 'proxy-test-step', proxyId: eventId, step, status: 'ok', value })
    }
    if (!r.ok) await sleep(900)
    emit({ type: 'proxy-test-step', proxyId: eventId, step: 'verdict', status: r.ok ? 'ok' : 'fail', value: r.health })
    return { ...r, at: nowIso() }
  }

  /** Proxy ajouté pendant la démo : résultat plausible (pays déduit du libellé, sinon France). */
  function fakeResult(type: ProxyType, label?: string): ProxyTestResult {
    const known = PROXY_SEED.find((s) => s[3].toLowerCase() === label?.trim().toLowerCase())
    const country = known?.[4] ?? 'FR'
    return testResult(type, label?.trim() || COUNTRIES[country].city, country, randIp(), 60 + Math.floor(Math.random() * 160), false, known?.[8])
  }

  async function generate(p: Profile) {
    p.status = 'generating'
    p.warmup.mode = 'accelerated'
    const px = proxyById(p.proxyId)
    const t0 = Date.now()
    // Score final réel une fois la génération terminée (âge simulé de 4 j et 3 sessions, §7.13).
    const finalP = structuredClone(p)
    Object.assign(finalP, { visitedDomains: domains(30), createdAt: new Date(t0 - 4 * DAY).toISOString(), lastLeakCheck: { at: nowIso(), webrtcLeak: false, webdriver: false } })
    finalP.cookies.count = finalP.cookies.target
    finalP.warmup.sessions = 3
    const final = scoreOf(finalP)
    const start = Math.min(52, final)
    for (;;) {
      await sleep(120)
      if (!profiles.includes(p)) return
      const t = Math.min(1, (Date.now() - t0) / 6500)
      p.cookies.count = Math.round(p.cookies.target * t)
      scripted.set(p.id, Math.round(start + (final - start) * t))
      push()
      if (t >= 1) break
    }
    const at = nowIso()
    Object.assign(p, {
      status: 'ready', visitedDomains: domains(30), createdAt: new Date(t0 - 4 * DAY).toISOString(), updatedAt: at, lastActivityAt: at,
      lastLeakCheck: { at, exitIp: px?.lastTest?.exitIp, webrtcLeak: false, timezoneSeen: p.timezone, languageSeen: p.locale, webdriver: false },
    })
    p.warmup = { ...p.warmup, sessions: 3, lastAt: at, finishedAt: at }
    scripted.delete(p.id)
    sessions.push({ id: `gen-${p.id}`, profileId: p.id, kind: 'generation', startedAt: new Date(t0).toISOString(), endedAt: at })
    push()
    toast('success', `${p.name} : ${p.cookies.target} cookies générés`)
  }

  async function warm(p: Profile) {
    if (p.status !== 'ready') return
    p.status = 'warming'
    push()
    await sleep(4000)
    if (!profiles.includes(p) || p.status !== 'warming') return
    const at = nowIso()
    p.status = 'ready'
    p.warmup = { ...p.warmup, sessions: p.warmup.sessions + 1, lastAt: at, mode: 'normal' }
    p.cookies.count = Math.min(p.cookies.target, p.cookies.count + 25)
    p.visitedDomains = domains(Math.min(30, p.visitedDomains.length + 4))
    p.lastActivityAt = at
    sessions.push({ id: `w-${Date.now()}`, profileId: p.id, kind: 'warmup', startedAt: at, endedAt: at })
    push()
  }

  async function liveLeakCheck(p: Profile) {
    leaks[p.id] = { steps: leakSteps(p, 'pending'), done: false, ok: false }
    push()
    for (let i = 0; i < 5; i++) {
      await sleep(420)
      const l = leaks[p.id]
      if (!l) return
      l.steps[i]!.status = 'ok'
      push()
    }
    const l = leaks[p.id]
    if (l) Object.assign(l, { done: true, ok: true })
    push()
  }

  function addRaw(input: ProxyInput): MockProxy {
    const px: MockProxy = {
      id: `px-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      protocol: input.protocol, host: input.host, port: input.port, username: input.username, password: input.password,
      type: input.type, mode: input.mode, label: input.label, rotationUrl: input.rotationUrl || undefined,
      ipHistory: [], createdAt: nowIso(),
    }
    proxies.push(px)
    return px
  }

  // ---------- API ----------

  const api: Api = {
    getState: async () => snapshot(),
    onState(cb) {
      stateSubs.add(cb)
      return () => stateSubs.delete(cb)
    },
    onEvent(cb) {
      eventSubs.add(cb)
      return () => eventSubs.delete(cb)
    },

    async createProfile(input) {
      const tether = input.network === 'tethering'
      const px = tether ? undefined : proxyById(input.proxyId)
      if (!tether && input.proxyId && (!px || owner(px.id))) throw new Error('Ce proxy est déjà attribué à un autre profil')
      const p = makeProfile(input, {
        id: `p-${Date.now().toString(36)}`, now: new Date(), index: profiles.length, seed: uniqueSeed(seeds()),
        proxyTest: tether ? lastTether : px?.lastTest, engine, screen: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 },
        noiseDefault: settings.noiseDefault,
      })
      if (tether && lastTether) p.tetherTest = lastTether
      profiles.push(p)
      if (input.cookies.generateOnCreate) void generate(p)
      push()
      return structuredClone(p)
    },
    async updateProfile(id, patch) {
      const p = mustProfile(id)
      if (patch.network === 'tethering') p.tetherTest = lastTether ?? p.tetherTest
      else if (patch.proxyId) {
        const o = owner(patch.proxyId)
        if (o && o.id !== id) throw new Error('Ce proxy est déjà attribué à un autre profil')
      }
      applyProfilePatch(p, patch, (pid) => proxyById(pid)?.lastTest)
      push()
      return structuredClone(p)
    },
    async deleteProfile(id) {
      const i = profiles.findIndex((p) => p.id === id)
      if (i >= 0) profiles.splice(i, 1)
      const r = running.indexOf(id)
      if (r >= 0) running.splice(r, 1)
      delete leaks[id]
      delete docs[id]
      for (const x of [...parcels, ...mails]) if (x.profileId === id) x.profileId = undefined
      push()
    },
    async regenerateFingerprint(id) {
      const p = mustProfile(id)
      redraw(p)
      p.updatedAt = nowIso()
      push()
      return structuredClone(p)
    },
    async launchProfile(id) {
      const p = mustProfile(id)
      if (running.includes(id)) return { launched: true, checks: [] }
      const tether = p.network === 'tethering'
      const px = tether ? undefined : proxyById(p.proxyId)
      let t = tether ? p.tetherTest : px?.lastTest
      const req = p.targetSite ? resolveSite(p.targetSite)?.country : undefined
      const checks: LaunchCheck[] = expectedChecks(p, tetherSource(p) ?? px, engine)
      const fail = (c: LaunchCheck, detail: string, fix?: LaunchCheck['fix']) => {
        Object.assign(c, { status: 'fail', detail, fix })
        emit({ type: 'launch-check', id, check: { ...c } })
        return { launched: false, checks: structuredClone(checks) }
      }
      for (const c of checks) {
        c.status = 'running'
        emit({ type: 'launch-check', id, check: { ...c } })
        await sleep(260)
        if (c.key === 'proxy' && tether) {
          const busy = profiles.find((x) => x.id !== id && x.network === 'tethering' && running.includes(x.id))
          if (busy) return fail(c, `« ${busy.name} » utilise déjà le partage de connexion : un seul profil à la fois sur la même IP.`)
          t = p.tetherTest = lastTether = phoneResult()
          c.value = expectedChecks(p, tetherSource(p), engine).find((x) => x.key === 'proxy')!.value
        }
        if (c.key === 'proxy' && !tether && !px) return fail(c, 'Aucun proxy attribué à ce profil.', 'changeProxy')
        if (c.key === 'proxy' && !tether && (!t?.ok || t.health === 'dead')) return fail(c, 'Proxy injoignable.', 'changeProxy')
        if (c.key === 'site' && req && t?.country !== req) return fail(c, `Le site exige une IP ${COUNTRIES[req].name} (${tether ? 'téléphone' : 'proxy'} : ${countryName(t?.country) ?? 'inconnu'}).`, 'changeProxy')
        if (c.key === 'timezone' && t?.timezone && p.timezone !== t.timezone) return fail(c, `Fuseau ${tether ? 'du téléphone' : 'du proxy'} : ${t.timezone}.`, 'alignSettings')
        c.status = 'ok'
        emit({ type: 'launch-check', id, check: { ...c } })
      }
      const at = nowIso()
      running.push(id)
      Object.assign(p, { lastLaunchedAt: at, lastActivityAt: at })
      sessions.push({ id: `m-${Date.now()}`, profileId: id, kind: 'manual', startedAt: at })
      void liveLeakCheck(p)
      push()
      return { launched: true, checks: structuredClone(checks) }
    },
    async stopProfile(id) {
      const r = running.indexOf(id)
      if (r >= 0) running.splice(r, 1)
      delete leaks[id]
      push()
    },
    async focusProfile() {
      toast('info', 'Fenêtre du profil au premier plan')
    },
    async getScore(id) {
      const p = mustProfile(id)
      return computeScore(p, tetherSource(p) ?? proxyById(p.proxyId), { seedUnique: profiles.filter((x) => x.fingerprint.seed === p.fingerprint.seed).length === 1, proxyShared: false, installedMajor: engine.major })
    },
    async startWarmup(id) {
      void warm(mustProfile(id))
    },
    async cancelWarmup(id) {
      const p = mustProfile(id)
      if (p.status === 'warming') p.status = 'ready'
      push()
    },
    async applyFix(id, fix) {
      const p = mustProfile(id)
      switch (fix) {
        case 'changeProxy':
          emit({ type: 'open-edit', id })
          return
        case 'testProxy':
          if (p.network === 'tethering') {
            p.tetherTest = await api.testConnection()
            push()
          } else if (p.proxyId) await api.testProxy(p.proxyId)
          return
        case 'warmup':
          void warm(p)
          return
        case 'alignSettings':
          p.auto = true
          realign(p)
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
    async exportProfile(id) {
      const p = mustProfile(id)
      if (running.includes(id)) throw new Error("Arrêtez le profil avant de l'exporter")
      await sleep(600)
      return { path: `C:\\Users\\demo\\Documents\\${p.name}.feurprofile` }
    },
    async importProfile() {
      throw new Error("Import disponible dans l'application de bureau")
    },

    async addProxy(input) {
      const px = addRaw(input)
      push()
      return pub(px)
    },
    async updateProxy(id, input) {
      const px = mustProxy(id)
      Object.assign(px, {
        protocol: input.protocol, host: input.host, port: input.port, username: input.username, type: input.type, mode: input.mode,
        label: input.label, rotationUrl: input.rotationUrl || undefined,
      })
      if (input.password !== undefined) px.password = input.password
      push()
      return pub(px)
    },
    async deleteProxy(id) {
      const i = proxies.findIndex((x) => x.id === id)
      if (i >= 0) proxies.splice(i, 1)
      for (const p of profiles) if (p.proxyId === id) p.proxyId = undefined
      push()
    },
    async importProxies(text, defaults) {
      const { items, errors } = parseProxyList(text)
      const ids = items.map(
        (it) =>
          addRaw({ protocol: it.protocol ?? defaults.protocol, host: it.host, port: it.port, username: it.username, password: it.password, type: defaults.type, mode: defaults.mode }).id,
      )
      push()
      return { added: ids.length, ids, errors }
    },
    async testProxy(id) {
      const px = mustProxy(id)
      const base = px.lastTest ?? fakeResult(px.type, px.label)
      const r = await simulateTest(id, base)
      px.lastTest = r
      if (r.exitIp) px.ipHistory = [...px.ipHistory, { ip: r.exitIp, at: r.at }].slice(-10)
      push()
      return r
    },
    async testProxyDraft(input) {
      return simulateTest('draft', fakeResult(input.type, input.label))
    },
    async rotateProxyIp(id) {
      const px = mustProxy(id)
      await sleep(700)
      const base = px.lastTest ?? fakeResult(px.type, px.label)
      const r: ProxyTestResult = { ...base, exitIp: randIp(), at: nowIso() }
      px.lastTest = r
      px.ipHistory = [...px.ipHistory, { ip: r.exitIp!, at: r.at }].slice(-10)
      push()
      return r
    },

    resolveSite: async (input) => resolveSite(input),

    async createGroup(name) {
      const g: Group = { id: `g-${Date.now().toString(36)}`, name: name.trim(), color: colorForIndex(groups.length), createdAt: nowIso() }
      groups.push(g)
      push()
      return g
    },
    async updateGroup(id, patch) {
      const g = groups.find((x) => x.id === id)
      if (!g) throw new Error('Groupe introuvable')
      if (patch.name) g.name = patch.name.trim()
      if (patch.color) g.color = patch.color
      push()
      return { ...g }
    },
    async deleteGroup(id) {
      const i = groups.findIndex((g) => g.id === id)
      if (i >= 0) groups.splice(i, 1)
      for (const p of profiles) if (p.groupId === id) p.groupId = undefined
      push()
    },
    async updateSettings(patch) {
      Object.assign(settings, patch)
      push()
      return structuredClone(settings)
    },
    redetectChrome: async () => engine,
    chooseChromePath: async () => null,
    async openDataFolder() {
      toast('info', "Ouverture du dossier : disponible dans l'application de bureau")
    },
    async openExternal(url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    getDashboard: async () => {
      const s = snapshot()
      return computeDashboard(s.profiles, sessions, running)
    },
    async showProfileMenu() {
      // Menu natif d'Electron : rien à afficher dans la démo web.
    },

    listDocuments: async (id) => (mustProfile(id), structuredClone(docs[id] ?? [])),
    async addDocuments(id) {
      mustProfile(id)
      const list = (docs[id] ??= [])
      list.unshift({ name: `document-${list.length + 1}.pdf`, size: 48_128, addedAt: nowIso() })
      return structuredClone(list)
    },
    async openDocument() {
      toast('info', "Ouverture du document : disponible dans l'application de bureau")
    },
    async trashDocument(id, name) {
      docs[id] = (docs[id] ?? []).filter((d) => d.name !== name)
      return structuredClone(docs[id])
    },
    async openDocumentsFolder() {
      toast('info', "Ouverture du dossier : disponible dans l'application de bureau")
    },
    async openInProfile(id, url) {
      const r = await api.launchProfile(id)
      if (!r.launched) throw new Error('Lancement impossible : contrôle en échec')
      toast('info', `${mustProfile(id).name} : ${new URL(url).hostname} ouvert dans le profil`)
    },
    async addParcels(input) {
      const numbers = parseTrackingNumbers(input.numbers).filter((n) => !parcels.some((x) => x.number === n))
      if (!numbers.length) throw new Error('Aucun nouveau numéro de suivi (déjà suivi ou non reconnu)')
      for (const n of numbers)
        parcels.push({ id: `pc-${n}`, carrier: input.carrier === 'auto' ? detectCarrier(n) : input.carrier, number: n, profileId: input.profileId, note: input.note || undefined, createdAt: nowIso() })
      push()
      return numbers.length
    },
    async deleteParcel(id) {
      const i = parcels.findIndex((x) => x.id === id)
      if (i >= 0) parcels.splice(i, 1)
      push()
    },
    async testConnection() {
      lastTether = await simulateTest('tether', phoneResult())
      return lastTether
    },
    async openSheetWindow(id) {
      mustProfile(id)
      // Démo : nouvelle fenêtre du navigateur, avec sa propre démo (les modifications n'y sont pas partagées).
      window.open(`?view=sheet&profile=${encodeURIComponent(id)}`, `sheet-${id}`, 'popup,width=400,height=640')
    },
    async addMails(input) {
      const r = MailInputZ.safeParse(input)
      if (!r.success) throw new Error(r.error.issues[0]?.message ?? 'Données invalides')
      const { profileId, note } = r.data
      if (profileId) mustProfile(profileId)
      const emails = newMails(r.data, mails, profiles)
      for (const email of emails) mails.push({ id: `ml-${email}`, email, profileId, note: note || undefined, createdAt: nowIso() })
      push()
      return emails.length
    },
    async updateMail(id, patch) {
      const m = mails.find((x) => x.id === id)
      if (!m) throw new Error('Mail introuvable')
      if (patch.profileId !== undefined) m.profileId = patch.profileId ? mustProfile(patch.profileId).id : undefined
      if (patch.note !== undefined) m.note = patch.note || undefined
      push()
    },
    async deleteMail(id) {
      const i = mails.findIndex((x) => x.id === id)
      if (i >= 0) mails.splice(i, 1)
      push()
    },
    async connectResend(domain, key) {
      await sleep(700)
      const r = ResendKeyZ.optional().safeParse(key)
      if (!r.success) throw new Error(r.error.issues[0].message)
      // Démo : la clé « re_refusee_demo » montre le refus.
      if (key === 're_refusee_demo') throw new Error('Clé Resend refusée : copiez-la de nouveau, ou créez-en une autre')
      const i = mailboxes.findIndex((b) => b.domain === domain)
      if (i < 0) mailboxes.push({ user: `*@${domain}`, domain, autoPdf: false, pending: true, resend: true })
      dnsChecks = 0
      push()
    },
    async checkResend(domain) {
      await sleep(400)
      // Démo : le domaine est validé peu à peu, puis prêt.
      const step = ++dnsChecks
      const ready = step > 5
      if (ready) {
        for (const b of mailboxes) if (b.domain === domain) b.pending = undefined
        settings.mailDomain = domain
        push()
        toast('success', `${domain} est prêt : ses adresses reçoivent et envoient des mails`)
      }
      return {
        ready, link: domain.startsWith('main') ? undefined : 'https://example.com/', oldMx: step > 4 ? [] : ['mx00.ancien.example', 'mx01.ancien.example'],
        records: [
          { type: 'MX', name: 'send', value: 'feedback-smtp.eu-west-1.amazonses.com', priority: 10, ok: step > 1 },
          { type: 'TXT', name: 'send', value: 'v=spf1 include:amazonses.com ~all', ok: step > 1 },
          { type: 'TXT', name: 'resend._domainkey', value: 'p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDsc4Lh8xilsngyKEgN2S84', ok: step > 2 },
          { type: 'MX', name: '@', value: 'inbound-smtp.eu-west-1.amazonaws.com', priority: 10, ok: step > 3 },
        ],
      }
    },
    async sendMail(_domain, draft) {
      const r = MailDraftZ.safeParse(draft)
      if (!r.success) throw new Error(r.error.issues[0].message)
      await sleep(700)
      const { from, to, subject, text } = r.data
      const uid = Math.max(...inbox.map((m) => m.uid), ...sentText.keys()) + 1
      sentText.set(uid, text)
      inbox = [{ folder: 'INBOX', uid, from, to, subject, date: nowIso(), seen: true, spam: false, pdf: false, sent: true }, ...inbox]
    },
    async copyMailboxPassword() {},
    async connectMailbox({ user, password }) {
      const domain = user.trim().toLowerCase().split('@')[1]
      if (!domain) throw new Error('Adresse mail invalide')
      await sleep(900)
      const old = mailboxes.find((b) => b.domain === domain)
      // Démo : le mot de passe « refus » montre l'écran d'échec.
      if (password === 'refus') throw new Error('Connexion refusée par le serveur mail : adresse ou mot de passe incorrect')
      if (old) mailboxes.splice(mailboxes.indexOf(old), 1)
      mailboxes.push({ user: user.trim(), domain, autoPdf: false, resend: false })
      settings.mailDomain = domain
      push()
    },
    async disconnectMailbox(domain) {
      const i = mailboxes.findIndex((b) => b.domain === domain)
      if (i >= 0) mailboxes.splice(i, 1)
      push()
    },
    async setAutoPdf(domain, on) {
      for (const b of mailboxes) if (b.domain === domain) b.autoPdf = on
      push()
    },
    listMessages: async (domain, address) => (
      await sleep(500),
      {
        list: structuredClone(
          inbox.filter((m) => {
            const mine = m.sent ? [m.from] : m.to
            return mine[0].endsWith(`@${domain}`) && (!address || mine.includes(address.toLowerCase())) && !hiddenSenders.includes(m.from)
          }),
        ),
      }
    ),
    async readMessage(_domain, ref) {
      const m = inbox.find(inRefs([ref]))
      if (!m) throw new Error('Mail introuvable')
      await sleep(250)
      m.seen = true
      if (m.sent) return { text: sentText.get(m.uid), attachments: [] }
      if (m.uid === 10) return { text: 'Bonjour,\n\nPouvez-vous me dire si l’article est encore disponible ?\n\nMerci,\nCamille', attachments: [] }
      const html = `<div style="max-width:560px;margin:24px auto;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#222"><h2 style="font-size:20px">${m.subject}</h2><p>Bonjour,</p><p>Merci pour votre confiance. Vous trouverez le détail ci-dessous.</p><p><a href="https://example.com/" style="display:inline-block;background:#222;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Voir le détail</a></p><p style="color:#777;font-size:13px">${m.fromName ?? m.from}</p></div>`
      return { html, attachments: m.pdf ? ['document.pdf'] : [] }
    },
    async mailAction(_domain, action, refs) {
      const hit = inbox.filter(inRefs(refs))
      if (action === 'pdf') return hit.filter((m) => m.pdf).length
      if (action === 'seen') for (const m of hit) m.seen = true
      else inbox = inbox.filter((m) => !hit.includes(m))
      return hit.length
    },
    async hideSender(address, hidden) {
      const i = hiddenSenders.indexOf(address)
      if (hidden && i < 0) hiddenSenders.push(address)
      if (!hidden && i >= 0) hiddenSenders.splice(i, 1)
      push()
    },
    async openWebmail(domain) {
      toast('info', `Webmail de ${domain} : s'ouvre dans une fenêtre de l'application de bureau`)
    },
    async openMailPdfFolder() {
      toast('info', "Ouverture du dossier : disponible dans l'application de bureau")
    },
    async openMail(id) {
      const m = mails.find((x) => x.id === id)
      const p = profiles.find((x) => x.id === (m ? m.profileId : id))
      const email = m?.email ?? p?.identity?.email
      if (!email) throw new Error('Mail introuvable')
      const url = webmailOf(email.split('@')[1])
      if (p && url) return api.openInProfile(p.id, url)
      toast('info', `${email} : s'ouvre dans une fenêtre de l'application de bureau`)
    },
  }
  return api
}
