import { describe, expect, it } from 'vitest'
import { computeScore, scoreLevel, type ScoreProxy } from '../../src/shared/score'
import { resolveSite, normalizeDomain } from '../../src/shared/presets'
import { parseProxyLine, parseProxyList } from '../../src/shared/proxyparse'
import { ageOn, colorForIndex, detectCarrier, initialsOf, newMails, parseTrackingNumbers, proxyLabel, proxyMeta, proxyLocation, trackingUrl } from '../../src/shared/derive'
import { fmtListDate } from '../../src/shared/format'
import { IdentityInputZ, MailInputZ } from '../../src/shared/schemas'
import { computeDashboard } from '../../src/shared/stats'
import { applyProfilePatch, autoSettings, chromeLook, expectedChecks, makeProfile, pickWindow, tetherSource } from '../../src/shared/profile'
import { countryName, languagesFor } from '../../src/shared/countries'
import { mulberry32, uniqueSeed } from '../../src/shared/random'
import type { Profile, ProxyTestResult, Session } from '../../src/shared/types'

const DAY = 86_400_000
const now = new Date('2026-12-16T12:00:00Z')

const zones = ['zen.spamhaus.org', 'bl.spamcop.net', 'dnsbl.dronebl.org', 'dnsbl-1.uceprotect.net']
const parisTest: ProxyTestResult = {
  at: now.toISOString(), ok: true, health: 'healthy', latencyMs: 84, exitIp: '203.0.113.7', country: 'FR', countryName: 'France',
  city: 'Paris', timezone: 'Europe/Paris', lat: 48.85, lon: 2.35, detectedType: 'residential', flaggedAsProxy: true,
  blacklists: zones.map((zone) => ({ zone, listed: false })), reasons: [],
}
const parisProxy: ScoreProxy = {
  type: 'residential', mode: 'static', lastTest: parisTest,
  ipHistory: [1, 2, 3].map(() => ({ ip: '203.0.113.7', at: now.toISOString() })),
}

function fixture(over: Partial<Profile> = {}): Profile {
  return {
    id: 'p1', name: 'Amazon FR 01', initials: 'AF', color: 'orange', targetSite: 'amazon.fr', presetId: 'amazon', proxyId: 'x1',
    country: 'FR', timezone: 'Europe/Paris', locale: 'fr-FR', languages: ['fr-FR', 'fr', 'en-US', 'en'], auto: true,
    fingerprint: { seed: 42, noise: false, os: 'windows', osLabel: 'Windows 11', browserMajor: 150, window: { width: 1536, height: 864 }, screen: { width: 1920, height: 1080 } },
    cookies: { target: 300, count: 300, generateOnCreate: true },
    warmup: { enabled: true, sessions: 3 },
    visitedDomains: Array.from({ length: 30 }, (_, i) => `site${i}.fr`),
    status: 'ready',
    lastLeakCheck: { at: now.toISOString(), webrtcLeak: false, webdriver: false },
    createdAt: new Date(now.getTime() - 4 * DAY).toISOString(),
    updatedAt: now.toISOString(),
    ...over,
  }
}

describe('score de confiance', () => {
  it('reproduit le 96 de la vidéo (35/19/10/15/7/10)', () => {
    const s = computeScore(fixture(), parisProxy, { seedUnique: true, installedMajor: 150, now })
    expect(s.criteria.map((c) => c.points)).toEqual([35, 19, 10, 15, 7, 10])
    expect(s.total).toBe(96)
    expect(s.level).toBe('EXCELLENT')
  })

  it('bruit d’empreinte activé : moins de points, et de quoi le couper', () => {
    const p = fixture()
    p.fingerprint.noise = true
    const c = computeScore(p, parisProxy, { seedUnique: true, installedMajor: 150, now }).criteria.find((x) => x.key === 'fingerprint')
    expect([c?.points, c?.fix]).toEqual([31, 'disableNoise'])
  })

  it('pénalise un profil sans proxy', () => {
    const s = computeScore(fixture({ proxyId: undefined }), undefined, { seedUnique: true, now })
    const by = Object.fromEntries(s.criteria.map((c) => [c.key, c]))
    expect(by.proxy?.points).toBe(0)
    expect(by.proxy?.fix).toBe('changeProxy')
    expect(by.ipStable?.points).toBe(0)
    expect(s.total).toBeLessThan(70)
  })

  it('pénalise un datacenter listé, lent et une graine en double', () => {
    const dc: ScoreProxy = {
      type: 'residential', mode: 'static', ipHistory: [{ ip: '198.51.100.1', at: '' }, { ip: '198.51.100.2', at: '' }],
      lastTest: { ...parisTest, detectedType: 'datacenter', latencyMs: 1200, blacklists: zones.map((zone, i) => ({ zone, listed: i < 2 })) },
    }
    const s = computeScore(fixture(), dc, { seedUnique: false, now })
    const by = Object.fromEntries(s.criteria.map((c) => [c.key, c.points]))
    expect(by.proxy).toBe(2 + 2 + 0 + 0)
    expect(by.ipStable).toBe(3)
    expect(by.fingerprint).toBe(35 - 7)
  })

  it('niveaux aux seuils', () => {
    expect([85, 84, 70, 69, 50, 49].map(scoreLevel)).toEqual(['EXCELLENT', 'BON', 'BON', 'MOYEN', 'MOYEN', 'FAIBLE'])
  })
})

describe('profil par site', () => {
  it('déduit le pays exigé', () => {
    expect(resolveSite('amazon.fr')?.country).toBe('FR')
    const uk = resolveSite('https://www.amazon.co.uk/gp/x')
    expect(uk?.domain).toBe('amazon.co.uk')
    expect(uk?.country).toBe('GB')
    expect(resolveSite('vinted.de')?.country).toBe('DE')
    expect(resolveSite('amazon.com')?.country).toBe('US')
    expect(resolveSite('amazon.com.be')?.country).toBe('BE')
    expect(resolveSite('leboncoin.fr')?.presetId).toBe('leboncoin')
  })

  it("génère les textes de l'encadré vert", () => {
    expect(resolveSite('amazon.fr')?.requirements).toEqual(['IP en France exigée', 'Proxy dédié, jamais partagé', 'Fuseau, langue, écran : automatiques'])
    expect(resolveSite('ebay.co.uk')?.requirements[0]).toBe('IP au Royaume-Uni exigée')
    expect(resolveSite('amazon.com')?.requirements[0]).toBe('IP aux États-Unis exigée')
    expect(resolveSite('monsite.com')?.requirements[0]).toBe('IP du pays du proxy')
    expect(resolveSite('etsy.com')?.country).toBeUndefined()
  })

  it('normalise et rejette', () => {
    expect(normalizeDomain('  HTTPS://WWW.Amazon.FR:443/x?y#z ')).toBe('amazon.fr')
    expect(resolveSite('pas un domaine')).toBeNull()
    expect(resolveSite('localhost')).toBeNull()
    expect(resolveSite('ads.google.com')?.startUrl).toBe('https://ads.google.com/')
    expect(resolveSite('amazon.fr')?.startUrl).toBe('https://www.amazon.fr/')
  })

  it('aligne fuseau, langue et position sur le proxy', () => {
    const a = autoSettings('amazon.fr', 7, parisTest)
    expect(a).toMatchObject({ country: 'FR', timezone: 'Europe/Paris', locale: 'fr-FR', languages: ['fr-FR', 'fr', 'en-US', 'en'] })
    expect(Math.abs(a.geolocation.latitude - 48.85)).toBeLessThanOrEqual(0.01)
    const de = autoSettings('monsite.com', 7, { ...parisTest, country: 'DE', timezone: 'Europe/Berlin', lat: 52.5, lon: 13.4 })
    expect(de).toMatchObject({ country: 'DE', timezone: 'Europe/Berlin', locale: 'de-DE' })
    expect(languagesFor('en-GB')).toEqual(['en-GB', 'en'])
  })
})

describe('import de proxys', () => {
  it('lit les 6 formats', () => {
    expect(parseProxyLine('51.15.12.34:1080')).toEqual({ ok: true, value: { host: '51.15.12.34', port: 1080, username: undefined, password: undefined } })
    expect(parseProxyLine('proxy.example.com:8000:bob:s3:cr3t')).toMatchObject({ ok: true, value: { host: 'proxy.example.com', port: 8000, username: 'bob', password: 's3:cr3t' } })
    expect(parseProxyLine('bob:pa%40ss@1.2.3.4:3128')).toMatchObject({ ok: true, value: { host: '1.2.3.4', port: 3128, username: 'bob', password: 'pa@ss' } })
    expect(parseProxyLine('socks5://bob:x@gw.example.net:1080')).toMatchObject({ ok: true, value: { protocol: 'socks5', host: 'gw.example.net', port: 1080 } })
    expect(parseProxyLine('http://1.2.3.4:8080')).toMatchObject({ ok: true, value: { protocol: 'http', port: 8080 } })
    expect(parseProxyLine('https://u:p@secure.example.com')).toMatchObject({ ok: true, value: { protocol: 'https', port: 443 } })
  })

  it('signale les lignes invalides avec leur numéro', () => {
    const r = parseProxyList('1.2.3.4:80\n\n# commentaire\nftp://1.2.3.4:21\nhost:99999\nn importe quoi\n5.6.7.8:3128')
    expect(r.items.map((i) => i.line)).toEqual([1, 7])
    expect(r.errors.map((e) => e.line)).toEqual([4, 5, 6])
  })
})

describe('fiche et suivi de colis', () => {
  it('âge révolu, la veille et le jour de l’anniversaire', () => {
    const d = new Date(2026, 11, 16)
    expect(ageOn('1990-12-17', d)).toBe(35)
    expect(ageOn('1990-12-16', d)).toBe(36)
    expect([ageOn(undefined, d), ageOn('16/12/1990', d), ageOn('2030-01-01', d)]).toEqual([undefined, undefined, undefined])
  })
  it('fiche : mail, téléphone et date validés, champs vides acceptés', () => {
    expect(IdentityInputZ.safeParse({ email: 'jean@example.com', phone: '+33 6 12 34 56 78', birthDate: '1990-12-16', address: '' }).success).toBe(true)
    expect(IdentityInputZ.safeParse({ email: 'jean@' }).success).toBe(false)
    expect(IdentityInputZ.safeParse({ phone: 'appelle-moi' }).success).toBe(false)
    expect(IdentityInputZ.safeParse({ birthDate: '1990-13-45' }).success).toBe(false)
  })
  it('numéros de suivi : extraits d’un texte collé, transporteur et lien', () => {
    expect(parseTrackingNumbers('1z 999 aa1 01 2345 6784, 1234567890\n1234567890 ; commande 9876543210')).toEqual(['1Z999AA10123456784', '1234567890', '9876543210'])
    expect(['1Z999AA10123456784', '1234567890'].map(detectCarrier)).toEqual(['ups', 'dhl'])
    expect(trackingUrl({ carrier: 'ups', number: '1Z999AA10123456784' })).toBe('https://www.ups.com/track?loc=fr_FR&tracknum=1Z999AA10123456784')
    expect(trackingUrl({ carrier: 'dhl', number: '1234567890' })).toBe('https://www.dhl.com/fr-fr/home/tracking.html?tracking-id=1234567890&submit=1')
  })
})

describe('dérivations', () => {
  it('initiales, teintes et libellés', () => {
    expect(['Amazon FR 01', 'perso', 'Boutique FR 01', 'Ads UK 03', '  '].map(initialsOf)).toEqual(['AF', 'PE', 'BF', 'AU', '?'])
    expect(colorForIndex(0)).toBe('blue')
    expect(colorForIndex(6)).toBe('orange')
    expect(colorForIndex(10)).toBe('blue')
    const px = { type: 'residential' as const, mode: 'static' as const, host: '1.2.3.4', lastTest: parisTest }
    expect(proxyLabel(px)).toBe('Résidentiel · Paris')
    expect(proxyMeta(px)).toBe('FR · fixe')
    expect(proxyLocation(parisTest)).toBe('France · Paris')
    expect(countryName('JP')).toBe('Japon')
  })

  it('graines et fenêtres', () => {
    const rng = mulberry32(1)
    const seeds = new Set(Array.from({ length: 200 }, () => uniqueSeed([], rng)))
    expect(seeds.size).toBe(200)
    for (let seed = 1; seed < 300; seed++) {
      const w = pickWindow(seed, { width: 1470, height: 923 })
      expect(w.width >= 1100 && w.width <= 1470 && w.height >= 720 && w.height <= 923).toBe(true)
    }
    expect(pickWindow(1, { width: 1024, height: 700 })).toEqual({ width: 1024, height: 700 }) // petit écran : plein cadre
  })

  it('réglages de Chrome : stables pour un profil, différents d’un profil à l’autre', () => {
    expect(chromeLook(42)).toEqual(chromeLook(42))
    const looks = Array.from({ length: 200 }, (_, i) => JSON.stringify(chromeLook(i + 1)))
    expect(new Set(looks).size).toBeGreaterThan(190)
    expect(looks.join()).not.toMatch(/undefined|null/)
  })

  it('crée un profil cohérent', () => {
    const p = makeProfile(
      { name: 'Amazon FR 01', targetSite: 'https://amazon.fr', proxyId: 'x', cookies: { target: 300, generateOnCreate: true } },
      { id: 'id', now, index: 6, seed: 99, proxyTest: parisTest, engine: { os: 'windows', osLabel: 'Windows 11', major: 150 }, screen: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 }, noiseDefault: true },
    )
    expect(p).toMatchObject({ initials: 'AF', color: 'orange', targetSite: 'amazon.fr', presetId: 'amazon', country: 'FR', timezone: 'Europe/Paris', status: 'ready' })
    expect(p.fingerprint.window.height).toBeLessThanOrEqual(1040)
  })

  it('partage de connexion : aucun proxy, contrôles et score adaptés', () => {
    const engine = { os: 'windows' as const, osLabel: 'Windows 11', major: 150 }
    const p = makeProfile(
      { name: 'Téléphone', network: 'tethering', proxyId: 'x', cookies: { target: 300, generateOnCreate: false } },
      { id: 'id', now, index: 0, seed: 7, proxyTest: undefined, engine, screen: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 }, noiseDefault: true },
    )
    expect([p.network, p.proxyId]).toEqual(['tethering', undefined])
    const checks = expectedChecks(p, tetherSource(p), { ...engine, found: true })
    expect(checks.find((c) => c.key === 'proxy')).toMatchObject({ label: 'Connexion', value: 'Téléphone · IP mobile exigée' })
    expect(checks.find((c) => c.key === 'webrtc')?.value).toBe('IP du téléphone uniquement')
    const ip = (x: Profile) => computeScore(x, tetherSource(x), { seedUnique: true, now }).criteria.find((c) => c.key === 'ipStable')
    expect(ip(p)).toMatchObject({ points: 0, hints: ['Connexion jamais testée : lancez le profil une fois.'] })
    // IP mobile : elle change à chaque reconnexion, sans pénalité.
    expect(ip({ ...p, tetherTest: { ...parisTest, detectedType: 'mobile' } })?.points).toBe(10)
  })

  it('modification : passer au partage libère le proxy, choisir un proxy le quitte', () => {
    const p = fixture()
    applyProfilePatch(p, { network: 'tethering' }, () => undefined)
    expect([p.network, p.proxyId]).toEqual(['tethering', undefined])
    applyProfilePatch(p, { proxyId: 'x2' }, () => parisTest)
    expect([p.network, p.proxyId]).toEqual([undefined, 'x2'])
  })
})

describe('tableau de bord', () => {
  it('range les sessions dans les 7 derniers jours, autour de minuit', () => {
    const local = new Date(2026, 11, 16, 0, 30) // 16 déc., 00 h 30 (heure locale)
    const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m, d, h, min).toISOString()
    const sessions: Session[] = [
      { id: 'a', profileId: 'p', kind: 'manual', startedAt: at(2026, 11, 16, 0, 5) },
      { id: 'b', profileId: 'p', kind: 'manual', startedAt: at(2026, 11, 15, 23, 59) },
      { id: 'c', profileId: 'p', kind: 'warmup', startedAt: at(2026, 11, 10, 0, 0) },
      { id: 'd', profileId: 'p', kind: 'warmup', startedAt: at(2026, 11, 9, 23, 59) },
    ]
    const d = computeDashboard(
      [fixture({ score: 90 }), fixture({ id: 'p2', score: 80, cookies: { target: 300, count: 120, generateOnCreate: false } })],
      sessions, ['p2'], local,
    )
    expect(d.days).toHaveLength(7)
    expect(d.days.map((x) => x.count)).toEqual([1, 0, 0, 0, 0, 1, 1])
    expect(d.days[6]?.today).toBe(true)
    expect(d.kpis).toEqual({ profiles: 2, running: 1, avgScore: 85, cookies: 420 })
    expect(d.recent.find((r) => r.id === 'p2')?.status).toBe('Lancé')
  })
})

describe('liste de mails', () => {
  it('complète les noms, écarte les doublons, refuse les entrées invalides', () => {
    const known = [{ email: 'deja@x.example' }]
    const fiche = [{ identity: { email: 'Fiche@x.example' } }]
    const add = (emails: string, domain?: string) => newMails({ emails, domain }, known, fiche)
    expect(add('Arthur.Dupont, carotte22\n\ncarotte22;autre@y.example, deja, fiche', 'x.example')).toEqual(['arthur.dupont@x.example', 'carotte22@x.example', 'autre@y.example'])
    expect(() => add('carotte22')).toThrow('Indiquez le domaine')
    expect(() => add('ok, arthur dupont, élo', 'x.example')).toThrow('Adresse invalide : arthur dupont, élo')
    expect(() => add('deja', 'x.example')).toThrow('Rien à ajouter')
    expect(MailInputZ.parse({ emails: 'a', domain: ' @X.Example ' }).domain).toBe('x.example')
    expect(MailInputZ.safeParse({ emails: 'a', domain: 'x' }).success).toBe(false)
  })
})

it('date courte des listes', () => {
  const now = new Date(2026, 11, 29, 15, 0)
  const at = (...a: [number, number, number, number, number]) => fmtListDate(new Date(...a).toISOString(), now)
  expect([at(2026, 11, 29, 9, 5), at(2026, 11, 28, 23, 59), at(2026, 11, 26, 8, 0), at(2026, 11, 12, 8, 0), at(2025, 11, 12, 8, 0)]).toEqual(['09:05', 'hier', 'sam', '12 déc.', '12/12/2025'])
})
