import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDnsbl } from '../../src/main/proxy/dnsbl'
import { upstreamUrl } from '../../src/main/proxy/relay'
import { detectType } from '../../src/main/proxy/tester'
import { emptyDb, loadDb, saveDbSync } from '../../src/main/store/db'
import { writePrefs } from '../../src/main/engine/prefs'
import { cmpVersion } from '../../src/main/engine/chrome'
import { SITES, baseDomain } from '../../src/main/robot/sites'
import { CONSENT_TEXT } from '../../src/main/robot/consent'
import { hourIn, inWindow, pickWarmups } from '../../src/main/robot/scheduler'
import type { Profile } from '../../src/shared/types'
import { COUNTRY_CODES } from '../../src/shared/constants'
import { normalizeDomain } from '../../src/shared/presets'

const tmp = () => mkdtempSync(join(tmpdir(), 'nova-test-'))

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
})

describe('prefs', () => {
  it('fusionne sans écraser les préférences existantes de Chrome', () => {
    const dir = tmp()
    writePrefs(dir, { name: 'A', languages: ['fr-FR', 'fr'] })
    const file = join(dir, 'Default', 'Preferences')
    const chromeWrote = JSON.parse(readFileSync(file, 'utf8'))
    chromeWrote.intl.selected_languages = 'fr-FR'
    chromeWrote.bookmark_bar = { show_on_all_tabs: true }
    writeFileSync(file, JSON.stringify(chromeWrote))
    writePrefs(dir, { name: 'B', languages: ['de-DE', 'de', 'en'] })
    const p = JSON.parse(readFileSync(file, 'utf8'))
    expect(p.intl).toEqual({ selected_languages: 'fr-FR', accept_languages: 'de-DE,de,en' })
    expect(p.bookmark_bar).toEqual({ show_on_all_tabs: true })
    expect(p.profile).toMatchObject({ name: 'B', exit_type: 'Normal', exited_cleanly: true })
    expect(p.webrtc.ip_handling_policy).toBe('disable_non_proxied_udp')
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
