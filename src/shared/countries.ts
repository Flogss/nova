import type { CountryCode } from './types'
import { COUNTRY_CODES } from './constants'

export interface CountryInfo {
  code: CountryCode
  name: string
  /** Préposition française : « en France », « au Canada », « aux États-Unis ». */
  prep: 'en' | 'au' | 'aux'
  locale: string
  tz: string
  tlds: string[]
  capital: [number, number]
  city: string
}

export const COUNTRIES: Record<CountryCode, CountryInfo> = {
  FR: { code: 'FR', name: 'France', prep: 'en', locale: 'fr-FR', tz: 'Europe/Paris', tlds: ['fr'], capital: [48.8566, 2.3522], city: 'Paris' },
  DE: { code: 'DE', name: 'Allemagne', prep: 'en', locale: 'de-DE', tz: 'Europe/Berlin', tlds: ['de'], capital: [52.52, 13.405], city: 'Berlin' },
  GB: { code: 'GB', name: 'Royaume-Uni', prep: 'au', locale: 'en-GB', tz: 'Europe/London', tlds: ['co.uk', 'org.uk', 'uk'], capital: [51.5074, -0.1278], city: 'Londres' },
  US: { code: 'US', name: 'États-Unis', prep: 'aux', locale: 'en-US', tz: 'America/New_York', tlds: ['us'], capital: [40.7128, -74.006], city: 'New York' },
  IT: { code: 'IT', name: 'Italie', prep: 'en', locale: 'it-IT', tz: 'Europe/Rome', tlds: ['it'], capital: [41.9028, 12.4964], city: 'Rome' },
  ES: { code: 'ES', name: 'Espagne', prep: 'en', locale: 'es-ES', tz: 'Europe/Madrid', tlds: ['es'], capital: [40.4168, -3.7038], city: 'Madrid' },
  CA: { code: 'CA', name: 'Canada', prep: 'au', locale: 'en-CA', tz: 'America/Toronto', tlds: ['ca'], capital: [43.6532, -79.3832], city: 'Toronto' },
  CH: { code: 'CH', name: 'Suisse', prep: 'en', locale: 'de-CH', tz: 'Europe/Zurich', tlds: ['ch'], capital: [47.3769, 8.5417], city: 'Zurich' },
  BE: { code: 'BE', name: 'Belgique', prep: 'en', locale: 'fr-BE', tz: 'Europe/Brussels', tlds: ['com.be', 'be'], capital: [50.8503, 4.3517], city: 'Bruxelles' },
  NL: { code: 'NL', name: 'Pays-Bas', prep: 'aux', locale: 'nl-NL', tz: 'Europe/Amsterdam', tlds: ['nl'], capital: [52.3676, 4.9041], city: 'Amsterdam' },
  PT: { code: 'PT', name: 'Portugal', prep: 'au', locale: 'pt-PT', tz: 'Europe/Lisbon', tlds: ['pt'], capital: [38.7223, -9.1393], city: 'Lisbonne' },
  PL: { code: 'PL', name: 'Pologne', prep: 'en', locale: 'pl-PL', tz: 'Europe/Warsaw', tlds: ['pl'], capital: [52.2297, 21.0122], city: 'Varsovie' },
  AT: { code: 'AT', name: 'Autriche', prep: 'en', locale: 'de-AT', tz: 'Europe/Vienna', tlds: ['at'], capital: [48.2082, 16.3738], city: 'Vienne' },
  IE: { code: 'IE', name: 'Irlande', prep: 'en', locale: 'en-IE', tz: 'Europe/Dublin', tlds: ['ie'], capital: [53.3498, -6.2603], city: 'Dublin' },
  SE: { code: 'SE', name: 'Suède', prep: 'en', locale: 'sv-SE', tz: 'Europe/Stockholm', tlds: ['se'], capital: [59.3293, 18.0686], city: 'Stockholm' },
}

export function isCountryCode(c: unknown): c is CountryCode {
  return typeof c === 'string' && (COUNTRY_CODES as readonly string[]).includes(c)
}

const regionNames = new Intl.DisplayNames(['fr'], { type: 'region' })

/** Nom français d'un pays, y compris hors de la liste prise en charge (« JP » → « Japon »). */
export function countryName(code?: string): string | undefined {
  if (!code) return undefined
  if (isCountryCode(code)) return COUNTRIES[code].name
  try {
    return regionNames.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

/** « fr-FR » → « FR ». */
export function countryFromLocale(locale: string): string | undefined {
  return /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(locale)?.[1]?.toUpperCase()
}

/** Liste Accept-Language crédible pour une locale. */
export function languagesFor(locale: string): string[] {
  const lang = locale.split('-')[0]
  if (lang === 'en') return locale === 'en' ? ['en'] : [locale, 'en']
  return [locale, lang, 'en-US', 'en']
}

/** « IP en France », « IP au Royaume-Uni ». */
export function ipPhrase(code: CountryCode): string {
  const c = COUNTRIES[code]
  return `IP ${c.prep} ${c.name}`
}

const TLD_MAP: [string, CountryCode][] = COUNTRY_CODES.flatMap((code) => COUNTRIES[code].tlds.map((t) => [t, code] as [string, CountryCode]))
  .sort((a, b) => b[0].length - a[0].length)

/** Pays déduit du domaine (ccTLD), ou undefined pour .com/.net/… */
export function tldCountry(domain: string): CountryCode | undefined {
  return TLD_MAP.find(([tld]) => domain === tld || domain.endsWith(`.${tld}`))?.[1]
}
