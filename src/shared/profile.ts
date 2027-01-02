import type { CountryCode, EngineInfo, LaunchCheck, NewProfileInput, Profile, ProfilePatch, ProxyTestResult, ProxyType, Size } from './types'
import { COUNTRIES, countryName, isCountryCode, languagesFor } from './countries'
import { colorForIndex, initialsOf, PROXY_TYPE_TILE } from './derive'
import { resolveSite } from './presets'
import { mulberry32, randInt } from './random'
import type { ScoreProxy } from './score'

export interface AutoSettings {
  country: CountryCode
  timezone: string
  locale: string
  languages: string[]
  geolocation: { latitude: number; longitude: number; accuracy: number }
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** Réglages dérivés du site cible et du dernier test du proxy (mode « auto »). */
export function autoSettings(targetSite: string | undefined, seed: number, test?: ProxyTestResult): AutoSettings {
  const required = targetSite ? resolveSite(targetSite)?.country : undefined
  const proxyCountry = isCountryCode(test?.country) ? test.country : undefined
  const country = required ?? proxyCountry ?? 'FR'
  // Langue, fuseau et position suivent l'IP réelle : c'est ce que les sites comparent.
  const local = COUNTRIES[proxyCountry ?? country]
  const [lat, lon] = test?.lat != null && test.lon != null ? [test.lat, test.lon] : local.capital
  const rng = mulberry32(seed ^ 0x5bd1e995)
  return {
    country,
    timezone: test?.timezone ?? local.tz,
    locale: local.locale,
    languages: languagesFor(local.locale),
    geolocation: {
      latitude: round6(lat + (rng() - 0.5) * 0.02),
      longitude: round6(lon + (rng() - 0.5) * 0.02),
      accuracy: 100 + Math.floor(rng() * 100),
    },
  }
}

/** Taille de fenêtre comme on la règle à la main, sans jamais dépasser l'écran. */
export function pickWindow(seed: number, work: Size): Size {
  const rng = mulberry32(seed ^ 0x9e3779b9)
  const side = (min: number, max: number) => (max <= min ? max : randInt(rng, min, max))
  return { width: side(1100, Math.min(work.width, 1680)), height: side(720, Math.min(work.height, 1080)) }
}

// shortcut: polices fournies avec macOS ; prévoir une autre liste si l'app sert sous Windows.
const SERIF = ['Times', 'Times New Roman', 'Georgia', 'Palatino', 'Baskerville', 'Charter', 'Hoefler Text']
const SANS = ['Helvetica', 'Helvetica Neue', 'Arial', 'Avenir Next', 'Lucida Grande']
const MONO = ['Menlo', 'Monaco', 'Courier New', 'Courier', 'Andale Mono']

/**
 * Paramètres de Chrome qui changent d'une personne à l'autre, tirés de la graine du profil. Chrome les applique vraiment :
 * un site n'y voit aucun trucage, alors qu'un faux processeur ou un faux écran se contredit d'une page à son « worker ».
 * Ne rien réordonner : les valeurs affichées des profils existants changeraient.
 */
export function chromeLook(seed: number) {
  const rng = mulberry32(seed ^ 0x2545f491)
  const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)] as T
  return {
    dark: pick([true, false]),
    bookmarksBar: pick([true, false]),
    serif: pick(SERIF),
    sans: pick(SANS),
    mono: pick(MONO),
    monoSize: pick([12, 13, 14]),
    /** Taille minimale du texte ; 0 = pas de minimum (réglage d'origine). */
    minSize: pick([0, 6, 8, 9, 10]),
  }
}

export interface MakeProfileCtx {
  id: string
  now: Date
  index: number
  seed: number
  proxyTest?: ProxyTestResult
  engine: Pick<EngineInfo, 'os' | 'osLabel' | 'major'>
  screen: Size
  workArea: Size
  noiseDefault: boolean
}

export function makeProfile(input: NewProfileInput, ctx: MakeProfileCtx): Profile {
  const site = input.targetSite ? resolveSite(input.targetSite) : null
  const iso = ctx.now.toISOString()
  return {
    id: ctx.id,
    name: input.name.trim(),
    initials: initialsOf(input.name),
    color: colorForIndex(ctx.index),
    groupId: input.groupId,
    targetSite: site?.domain,
    presetId: site?.presetId,
    proxyId: input.network === 'tethering' ? undefined : input.proxyId,
    network: input.network === 'tethering' ? 'tethering' : undefined,
    ...autoSettings(site?.domain, ctx.seed, ctx.proxyTest),
    auto: true,
    fingerprint: {
      seed: ctx.seed,
      noise: ctx.noiseDefault,
      os: ctx.engine.os,
      osLabel: ctx.engine.osLabel,
      browserMajor: ctx.engine.major ?? 0,
      window: pickWindow(ctx.seed, ctx.workArea),
      screen: ctx.screen,
    },
    cookies: { target: input.cookies.target, count: 0, generateOnCreate: input.cookies.generateOnCreate },
    warmup: { enabled: true, sessions: 0 },
    visitedDomains: [],
    status: 'ready',
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Les 8 lignes de la vérification avant lancement, avec les valeurs attendues (affichées estompées). */
export function expectedChecks(p: Profile, proxy: { type: ProxyType; lastTest?: ProxyTestResult } | undefined, engine: EngineInfo): LaunchCheck[] {
  const t = proxy?.lastTest
  const site = p.targetSite ? resolveSite(p.targetSite) : null
  const tether = p.network === 'tethering'
  const proxyValue = tether
    ? `Téléphone · ${countryName(t?.country) ?? 'IP mobile exigée'}`
    : proxy
      ? `${countryName(t?.country) ?? 'Pays inconnu'} · ${PROXY_TYPE_TILE[t?.detectedType ?? proxy.type]}`
      : 'aucun'
  return [
    { key: 'browser', label: 'Navigateur', value: engine.found ? `Chrome ${engine.major ?? ''}`.trim() : 'Introuvable', status: 'pending' },
    { key: 'fingerprint', label: 'Empreinte', value: p.fingerprint.noise ? 'bruit ajouté' : 'propre au profil', status: 'pending' },
    { key: 'proxy', label: tether ? 'Connexion' : 'Proxy', value: proxyValue, status: 'pending' },
    { key: 'site', label: 'Site cible', value: site ? `${site.domain}${site.country ? ` · IP ${COUNTRIES[site.country].name}` : ''}` : 'aucun', status: 'pending' },
    { key: 'timezone', label: 'Fuseau horaire', value: p.timezone, status: 'pending' },
    { key: 'language', label: 'Langue', value: p.locale, status: 'pending' },
    { key: 'webrtc', label: 'WebRTC', value: tether ? 'IP du téléphone uniquement' : 'IP du proxy uniquement', status: 'pending' },
    { key: 'dns', label: 'DNS', value: tether ? 'via le téléphone' : 'via le proxy', status: 'pending' },
  ]
}

/**
 * Applique un ProfilePatch déjà validé (main et démo). L'appelant vérifie avant que le proxy n'est pas attribué ailleurs.
 * En mode auto, changer le site ou le proxy recalcule pays, fuseau, langue et position.
 */
export function applyProfilePatch(p: Profile, patch: ProfilePatch, proxyTest: (proxyId?: string) => ProxyTestResult | undefined, now = new Date()): Profile {
  if (patch.name !== undefined) {
    p.name = patch.name.trim()
    p.initials = initialsOf(p.name)
  }
  if (patch.targetSite !== undefined) {
    const site = patch.targetSite ? resolveSite(patch.targetSite) : null
    p.targetSite = site?.domain
    p.presetId = site?.presetId
  }
  if (patch.proxyId !== undefined) p.proxyId = patch.proxyId ?? undefined
  if (patch.network !== undefined) p.network = patch.network === 'tethering' ? 'tethering' : undefined
  else if (patch.proxyId) p.network = undefined // choisir un proxy quitte le partage de connexion
  if (p.network) p.proxyId = undefined // le proxy est libéré
  if (patch.groupId !== undefined) p.groupId = patch.groupId ?? undefined
  if (patch.noise !== undefined) p.fingerprint.noise = patch.noise
  if (patch.warmupEnabled !== undefined) p.warmup.enabled = patch.warmupEnabled
  if (patch.timezone || patch.locale) {
    p.auto = false
    if (patch.timezone) p.timezone = patch.timezone
    if (patch.locale) {
      p.locale = patch.locale
      p.languages = languagesFor(patch.locale)
    }
  }
  if (patch.auto !== undefined) p.auto = patch.auto
  if (patch.identity !== undefined) {
    // Champs vides retirés ; fiche vide = pas de fiche.
    const id = Object.fromEntries(Object.entries(patch.identity).filter(([, v]) => v))
    p.identity = Object.keys(id).length ? id : undefined
  }
  if (p.auto && (patch.targetSite !== undefined || patch.proxyId !== undefined || patch.network !== undefined || patch.auto)) {
    Object.assign(p, autoSettings(p.targetSite, p.fingerprint.seed, p.network === 'tethering' ? p.tetherTest : proxyTest(p.proxyId)))
  }
  p.updatedAt = now.toISOString()
  return p
}

/** Le téléphone vu comme une source de connexion (score, contrôles) d'un profil en partage de connexion. */
export const tetherSource = (p: Profile): ScoreProxy | undefined =>
  p.network === 'tethering' ? { type: 'mobile', mode: 'static', lastTest: p.tetherTest, ipHistory: [], tethering: true } : undefined
