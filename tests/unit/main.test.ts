import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDnsbl } from '../../src/main/proxy/dnsbl'
import { networkSignature, onIphoneHotspot } from '../../src/main/proxy/network'
import { openRelay, upstreamUrl } from '../../src/main/proxy/relay'
import { detectType } from '../../src/main/proxy/tester'
import { lookupFraudScore, lookupIp } from '../../src/main/proxy/ipintel'
import { MockAgent, ProxyAgent, fetch } from 'undici'
import { emptyDb, loadDb, saveDbSync } from '../../src/main/store/db'
import { writePrefs } from '../../src/main/engine/prefs'
import { cmpVersion } from '../../src/main/engine/chrome'
import { SITES, baseDomain } from '../../src/main/robot/sites'
import { CONSENT_TEXT } from '../../src/main/robot/consent'
import { hourIn, inWindow, pickWarmups } from '../../src/main/robot/scheduler'
import type { Manifest, Profile } from '../../src/shared/types'
import { BAD_FILE, decryptManifest, encryptManifest, readProfileFiles, writeProfileFiles } from '../../src/main/transfer/transfer'
import { COUNTRY_CODES } from '../../src/shared/constants'
import { normalizeDomain } from '../../src/shared/presets'
import { chromeLook, makeProfile } from '../../src/shared/profile'

const tmp = () => mkdtempSync(join(tmpdir(), 'feur-test-'))

describe('dnsbl', () => {
  it('interroge les 4 zones avec l’IP inversée et interprète les réponses', async () => {
    const asked: string[] = []
    const res = await checkDnsbl('1.2.3.4', async (name) => {
      asked.push(name)
      if (name.endsWith('spamhaus.org')) return ['127.0.0.2']
      if (name.endsWith('spamcop.net')) return ['127.255.255.254']
      const e = Object.assign(new Error('nx'), { code: name.endsWith('dronebl.org') ? 'ENOTFOUND' : 'ETIMEOUT' })
      throw e
    })
    expect(asked[0]).toBe('4.3.2.1.zen.spamhaus.org')
    expect(res.map((r) => r.listed)).toEqual([true, null, false, null])
  })
  it('Spamhaus PBL (IP résidentielle) : non listée', async () => {
    expect((await checkDnsbl('1.2.3.4', async () => ['127.0.0.10']))[0].listed).toBe(false)
    expect((await checkDnsbl('1.2.3.4', async () => ['127.0.0.11', '127.0.0.4']))[0].listed).toBe(true)
  })
  it('IPv6 : non vérifiable', async () => {
    const res = await checkDnsbl('2001:db8::1', async () => ['127.0.0.2'])
    expect(res.every((r) => r.listed === null)).toBe(true)
  })
})

describe('db', () => {
  it('aller-retour, copie .bak, sessions de plus de 120 jours purgées', () => {
    const file = join(tmp(), 'db.json')
    const db = emptyDb()
    const now = Date.parse('2026-12-16T12:00:00Z')
    db.sessions = [
      { id: 'old', profileId: 'p', kind: 'manual', startedAt: new Date(now - 130 * 86_400_000).toISOString() },
      { id: 'new', profileId: 'p', kind: 'manual', startedAt: new Date(now - 86_400_000).toISOString() },
    ]
    saveDbSync(file, db)
    saveDbSync(file, db)
    expect(readdirSync(join(file, '..')).sort()).toEqual(['db.json', 'db.json.bak'])
    const { db: back, corrupt } = loadDb(file, now)
    expect(corrupt).toBeUndefined()
    expect(back.sessions.map((s) => s.id)).toEqual(['new'])
  })
  it('fichier corrompu : mis de côté, base vide', () => {
    const dir = tmp()
    const file = join(dir, 'db.json')
    writeFileSync(file, '{pas du json')
    const { db, corrupt } = loadDb(file, 42)
    expect(db.profiles).toEqual([])
    expect(corrupt).toBe(join(dir, 'db.corrupt-42.json'))
    expect(readdirSync(dir)).toEqual(['db.corrupt-42.json'])
  })
  it('base d’avant la suppression de la licence : chargée telle quelle', () => {
    const file = join(tmp(), 'db.json')
    const old = emptyDb()
    writeFileSync(file, JSON.stringify({ ...old, settings: { ...old.settings, license: { plan: 'Pro', maxProfiles: 100 } } }))
    const { db, corrupt } = loadDb(file, 42)
    expect(corrupt).toBeUndefined()
    expect(db.settings).toEqual(old.settings)
  })
  it('base d’avant les colis, les fiches et les mails : chargée, listes vides', () => {
    const file = join(tmp(), 'db.json')
    const { parcels: _, mails: __, ...old } = emptyDb()
    writeFileSync(file, JSON.stringify(old))
    const { db, corrupt } = loadDb(file, 42)
    expect(corrupt).toBeUndefined()
    expect([db.parcels, db.mails]).toEqual([[], []])
  })
})

describe('bruit d’empreinte des anciens profils', () => {
  it('coupé une fois au premier chargement, puis laissé au choix', () => {
    const file = join(tmp(), 'db.json')
    const { noiseOff: _, ...old } = emptyDb()
    const size = { width: 1470, height: 956 }
    const p = makeProfile({ name: 'Ancien', cookies: { target: 300, generateOnCreate: false } }, { id: 'a', now: new Date(), index: 0, seed: 5, engine: { os: 'macos', osLabel: 'macOS 27', major: 159 }, screen: size, workArea: size, noiseDefault: true })
    writeFileSync(file, JSON.stringify({ ...old, profiles: [p], settings: { ...old.settings, noiseDefault: true } }))
    const first = loadDb(file).db
    expect([first.profiles[0]?.fingerprint.noise, first.settings.noiseDefault]).toEqual([false, false])
    first.profiles[0]!.fingerprint.noise = true
    saveDbSync(file, first)
    expect(loadDb(file).db.profiles[0]?.fingerprint.noise).toBe(true)
  })
})

describe('prefs', () => {
  it('fusionne sans écraser les préférences existantes de Chrome', () => {
    const dir = tmp()
    const fp = { seed: 1 } as Profile['fingerprint']
    writePrefs(dir, { name: 'A', languages: ['fr-FR', 'fr'], fingerprint: fp })
    const file = join(dir, 'Default', 'Preferences')
    const chromeWrote = JSON.parse(readFileSync(file, 'utf8'))
    chromeWrote.intl.selected_languages = 'fr-FR'
    const bar = !chromeWrote.bookmark_bar.show_on_all_tabs // la personne change ce réglage dans Chrome
    chromeWrote.bookmark_bar.show_on_all_tabs = bar
    writeFileSync(file, JSON.stringify(chromeWrote))
    writePrefs(dir, { name: 'B', languages: ['de-DE', 'de', 'en'], fingerprint: fp })
    const p = JSON.parse(readFileSync(file, 'utf8'))
    expect(p.intl).toEqual({ selected_languages: 'fr-FR', accept_languages: 'de-DE,de,en' })
    expect(p.bookmark_bar).toEqual({ show_on_all_tabs: bar }) // son choix est gardé
    expect(p.profile).toMatchObject({ name: 'B', exit_type: 'Normal', exited_cleanly: true })
    expect(p.webrtc.ip_handling_policy).toBe('disable_non_proxied_udp')
  })
  it('réglages tirés au sort : posés au premier lancement, puis à chaque nouveau tirage', () => {
    const dir = tmp()
    const read = () => JSON.parse(readFileSync(join(dir, 'Default', 'Preferences'), 'utf8'))
    for (const seed of [1, 2, 3]) {
      writePrefs(dir, { name: 'A', languages: ['fr'], fingerprint: { seed } as Profile['fingerprint'] })
      const look = chromeLook(seed)
      const p = read()
      expect(p.browser).toEqual({ check_default_browser: false, theme: { color_scheme2: look.dark ? 2 : 1 } })
      expect(p.bookmark_bar.show_on_all_tabs).toBe(look.bookmarksBar)
      expect(p.webkit.webprefs.fonts.sansserif.Zyyy).toBe(look.sans)
    }
  })
})

describe('proxy', () => {
  it('URL amont : identifiants encodés, IPv6 entre crochets', () => {
    expect(upstreamUrl({ protocol: 'socks5', host: '1.2.3.4', port: 1080, username: 'u@x', password: 'p:w' })).toBe('socks5://u%40x:p%3Aw@1.2.3.4:1080')
    expect(upstreamUrl({ protocol: 'http', host: '::1', port: 8080 })).toBe('http://[::1]:8080')
  })
  it('type détecté', () => {
    expect(detectType({ mobile: true, hosting: true }, 'residential')).toBe('mobile')
    expect(detectType({ hosting: true }, 'residential')).toBe('datacenter')
    expect(detectType({}, 'isp')).toBe('isp')
    expect(detectType({}, 'datacenter')).toBe('residential')
  })
  it('ipapi.is sans clé : repli sur ip-api (le format anonyme n’a ni code pays ni type)', async () => {
    const agent = new MockAgent()
    agent.disableNetConnect()
    agent.get('http://ip-api.com').intercept({ path: (p) => p.startsWith('/json/'), method: 'GET' })
      .reply(200, { status: 'success', query: '203.0.113.7', countryCode: 'fr', timezone: 'Europe/Paris', hosting: true })
    expect(await lookupIp(agent, 'ipapi.is', undefined, AbortSignal.timeout(2000))).toMatchObject({ ip: '203.0.113.7', country: 'FR', hosting: true })
  })
  it('score de fraude IPQualityScore : valeur, puis erreur de clé remontée', async () => {
    const agent = new MockAgent()
    agent.disableNetConnect()
    const pool = agent.get('https://ipqualityscore.com')
    pool.intercept({ path: '/api/json/ip/cle/203.0.113.7?strictness=1&allow_public_access_points=true', method: 'GET' })
      .reply(200, { success: true, fraud_score: 88, proxy: true })
    pool.intercept({ path: (p) => p.startsWith('/api/json/ip/mauvaise/'), method: 'GET' })
      .reply(200, { success: false, message: 'Invalid or unauthorized key.' })
    expect(await lookupFraudScore(agent, 'cle', '203.0.113.7', AbortSignal.timeout(2000))).toBe(88)
    await expect(lookupFraudScore(agent, 'mauvaise', '203.0.113.7', AbortSignal.timeout(2000))).rejects.toThrow('Invalid or unauthorized key.')
  })
  it('partage de connexion : signature du réseau et détection du partage iPhone', () => {
    const ifaces = {
      lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
      en0: [{ address: '172.20.10.3', family: 'IPv4', internal: false }, { address: 'fe80::1', family: 'IPv6', internal: false }],
      bridge100: [{ address: '192.168.2.1', family: 'IPv4', internal: false }],
      awdl0: [{ address: 'fe80::2', family: 'IPv6', internal: false }],
    }
    expect(networkSignature(ifaces as never)).toBe('172.20.10.3')
    // Un VPN change l'IP de sortie : il fait partie de la signature.
    expect(networkSignature({ ...ifaces, utun4: [{ address: '10.8.0.2', family: 'IPv4', internal: false }] } as never)).toBe('10.8.0.2,172.20.10.3')
    expect(onIphoneHotspot('172.20.10.3')).toBe(true)
    expect(onIphoneHotspot('172.20.10.1')).toBe(false) // adresse du téléphone lui-même
    expect(onIphoneHotspot('172.20.10.3,192.168.1.20')).toBe(false) // un autre réseau pourrait porter la sortie
    expect(onIphoneHotspot('')).toBe(false)
  })
  it('relais sans proxy : direct tant que la garde l’autorise, bloqué ensuite', async () => {
    const server = createServer((_req, res) => res.end('ok'))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    let allowed = true
    const relay = await openRelay(null, () => allowed)
    // Un agent par requête : chacune ouvre son propre tunnel, donc repasse par la garde.
    const get = async () => {
      const agent = new ProxyAgent(relay.url)
      try {
        const r = await fetch(url, { dispatcher: agent })
        return `${r.status} ${await r.text()}`
      } catch (e) {
        return String((e as Error & { cause?: Error }).cause?.message ?? e)
      } finally {
        await agent.close()
      }
    }
    try {
      expect(await get()).toBe('200 ok')
      allowed = false
      expect(await get()).toMatch(/503/)
    } finally {
      await relay.close()
      server.close()
    }
  })
  it('comparaison de versions Chrome', () => {
    expect(['131.0.6778.86', '131.0.6778.108', '99.0.1.1'].sort(cmpVersion)).toEqual(['99.0.1.1', '131.0.6778.86', '131.0.6778.108'])
  })
})

describe('robot : sites', () => {
  it('listes par pays : tailles minimales, domaines valides, sans doublon', () => {
    for (const c of COUNTRY_CODES) {
      const list = SITES[c]
      const min = ['FR', 'DE', 'GB', 'US', 'IT', 'ES'].includes(c) ? 40 : ['CA', 'CH', 'BE', 'NL'].includes(c) ? 25 : 20
      expect(list.length, c).toBeGreaterThanOrEqual(min)
      expect(new Set(list).size, c).toBe(list.length)
      for (const d of list) expect(normalizeDomain(d), d).toBe(d)
    }
  })
  it('domaine enregistrable', () => {
    expect(baseDomain('www.lemonde.fr')).toBe('lemonde.fr')
    expect(baseDomain('m.lemonde.fr')).toBe('lemonde.fr')
    expect(baseDomain('news.bbc.co.uk')).toBe('bbc.co.uk')
    expect(baseDomain('abcnews.go.com')).toBe('go.com')
    expect(baseDomain('oesterreich.gv.at')).toBe('oesterreich.gv.at')
    expect(baseDomain('192.168.1.10')).toBe('192.168.1.10')
  })
})

describe('robot : consentement', () => {
  it('texte exact des boutons, apostrophes droites ou typographiques', () => {
    for (const t of ['Tout accepter', '  ACCEPTER ', "J'accepte", 'J’accepte', 'Alle akzeptieren']) expect(CONSENT_TEXT.test(t), t).toBe(true)
    for (const t of ['Accepter les cookies essentiels', 'Refuser', 'Personnaliser']) expect(CONSENT_TEXT.test(t), t).toBe(false)
  })
})

describe('robot : planificateur', () => {
  const now = new Date('2026-12-16T10:00:00Z') // 11 h à Paris, 5 h à New York
  const H = 3_600_000
  const mk = (id: string, hoursAgo: number, extra: Partial<Profile> = {}) =>
    ({
      id, status: 'ready', timezone: 'Europe/Paris', createdAt: new Date(now.getTime() - 900 * H).toISOString(),
      fingerprint: { seed: 1 }, warmup: { enabled: true, sessions: 1, lastAt: new Date(now.getTime() - hoursAgo * H).toISOString() }, ...extra,
    }) as unknown as Profile
  const w = { enabled: true, intervalHours: 24, windowStart: 9, windowEnd: 22, maxParallel: 2 }

  it('fenêtre horaire, y compris à cheval sur minuit', () => {
    expect(hourIn('Europe/Paris', now)).toBe(11)
    expect(inWindow(11, 9, 22)).toBe(true)
    expect(inWindow(22, 9, 22)).toBe(false)
    expect(inWindow(23, 22, 6)).toBe(true)
    expect(inWindow(12, 22, 6)).toBe(false)
  })
  it('éligibilité, ordre du plus ancien, places libres', () => {
    const ps = [
      mk('recent', 10), mk('ancien', 100), mk('moyen', 40), mk('lance', 100), mk('nuit-ny', 100, { timezone: 'America/New_York' }),
      mk('off', 100, { warmup: { enabled: false, sessions: 0 } } as Partial<Profile>), mk('occupe', 100, { status: 'warming' }),
    ]
    expect(pickWarmups(ps, w, 0, (id) => id === 'lance', now).map((p) => p.id)).toEqual(['ancien', 'moyen'])
    expect(pickWarmups(ps, w, 1, () => false, now).map((p) => p.id)).toEqual(['ancien'])
    expect(pickWarmups(ps, w, 2, () => false, now)).toEqual([])
    expect(pickWarmups(ps, { ...w, enabled: false }, 0, () => false, now)).toEqual([])
  })
})

describe('transfert', () => {
  const manifest: Manifest = {
    format: 'feur-profile', version: 1, exportedAt: '2026-12-16T00:00:00.000Z', app: 'Feur AntiDetect 1.0.0',
    profile: {
      name: 'Boutique', color: 'blue', country: 'FR', timezone: 'Europe/Paris', locale: 'fr-FR', languages: ['fr-FR', 'fr'], auto: true,
      fingerprint: { seed: 1, noise: true, os: 'macos', osLabel: 'macOS 27', browserMajor: 159, window: { width: 1200, height: 800 }, screen: { width: 1512, height: 982 } },
      visitedDomains: ['lemonde.fr'], createdAt: '2026-12-01T00:00:00.000Z', cookies: { target: 300, count: 120 }, warmup: { sessions: 3 },
    },
    cookies: [{ name: 'a', value: 'b', domain: '.lemonde.fr', path: '/', expires: -1, httpOnly: false, secure: true, sameSite: 'Lax' }],
    files: { History: Buffer.from('historique').toString('base64') },
  }

  it('aller-retour chiffré ; mauvais mot de passe ou fichier altéré → même message', async () => {
    const buf = await encryptManifest(manifest, 'motdepasse-solide')
    expect(buf.subarray(0, 6).toString()).toBe('FEURP1')
    expect(await decryptManifest(buf, 'motdepasse-solide')).toEqual(manifest)
    await expect(decryptManifest(buf, 'mauvais-mot-de-passe')).rejects.toThrow(BAD_FILE)
    const tampered = Buffer.from(buf)
    tampered[tampered.length - 1] ^= 1
    await expect(decryptManifest(tampered, 'motdepasse-solide')).rejects.toThrow(BAD_FILE)
    await expect(decryptManifest(Buffer.from('pas un profil'), 'x')).rejects.toThrow(BAD_FILE)
  })

  it('fichiers du profil : aller-retour, verrous ignorés, chemins hors liste refusés', () => {
    const src = tmp()
    writeProfileFiles(src, { History: 'aGk=', 'Local Storage/leveldb/000003.log': 'bG9n', 'Local Storage/leveldb/CURRENT': 'Yw==' })
    writeFileSync(join(src, 'Default', 'Local Storage', 'leveldb', 'LOCK'), '')
    const files = readProfileFiles(src)
    expect(Object.keys(files).sort()).toEqual(['History', 'Local Storage/leveldb/000003.log', 'Local Storage/leveldb/CURRENT'])
    const dst = tmp()
    writeProfileFiles(dst, files)
    expect(readFileSync(join(dst, 'Default', 'History'), 'utf8')).toBe('hi')
    for (const bad of ['../evil', 'Local Storage/leveldb/..', 'Local Storage/leveldb/../../x', 'Cookies', '/etc/passwd'])
      expect(() => writeProfileFiles(dst, { [bad]: 'eA==' }), bad).toThrow(BAD_FILE)
  })
})
