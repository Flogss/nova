import type { CardColor, MailInput, Profile, ProxyMode, ProxyTestResult, ProxyType } from './types'
import { CARD_COLORS, GMAIL_URL, OUTLOOK_URL } from './constants'
import { countryName } from './countries'
import { isEmail } from './schemas'

/** « Amazon FR 01 » → « AF », « perso » → « PE ». */
export function initialsOf(name: string): string {
  const words = name.trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const [a, b] = words
  if (!a) return '?'
  if (!b) return a.slice(0, 2).toUpperCase()
  return (a.charAt(0) + b.charAt(0)).toUpperCase()
}

export const colorForIndex = (i: number): CardColor => CARD_COLORS[((i % CARD_COLORS.length) + CARD_COLORS.length) % CARD_COLORS.length] as CardColor

export const PROXY_TYPE_LABEL: Record<ProxyType, string> = { residential: 'Résidentiel', mobile: 'Mobile', isp: 'ISP', datacenter: 'Datacenter' }
/** Tuile « Type » du test (accord avec « IP »). */
export const PROXY_TYPE_TILE: Record<ProxyType, string> = { residential: 'Résidentielle', mobile: 'Mobile', isp: 'ISP', datacenter: 'Datacenter' }
export const MODE_LABEL: Record<ProxyMode, string> = { static: 'fixe', rotating: 'rotatif' }
export const PROTOCOL_LABEL = { http: 'HTTP', https: 'HTTPS', socks5: 'SOCKS5' } as const

export interface ProxyLike { type: ProxyType; mode: ProxyMode; host: string; label?: string; lastTest?: ProxyTestResult }

export const proxyCity = (p: ProxyLike) => p.label || p.lastTest?.city || p.host
/** « Résidentiel · Paris » */
export const proxyLabel = (p: ProxyLike) => `${PROXY_TYPE_LABEL[p.type]} · ${proxyCity(p)}`
export const proxyCountry = (p: ProxyLike) => p.lastTest?.country
/** « FR · fixe » */
export const proxyMeta = (p: ProxyLike) => `${p.lastTest?.country ?? '—'} · ${MODE_LABEL[p.mode]}`

/** « France · Paris » */
export function proxyLocation(t?: ProxyTestResult): string {
  if (!t?.country) return '—'
  const name = t.countryName ?? countryName(t.country) ?? t.country
  return t.city ? `${name} · ${t.city}` : name
}

/** Âge révolu à la date `now` (date de naissance AAAA-MM-JJ), ou undefined si la date est vide ou invalide. */
export function ageOn(birthDate: string | undefined, now = new Date()): number | undefined {
  const m = birthDate?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return undefined
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const age = now.getFullYear() - y - (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d) ? 1 : 0)
  return age >= 0 && age < 150 ? age : undefined
}

export type Carrier = 'dhl' | 'ups'
export const CARRIER_LABEL: Record<Carrier, string> = { dhl: 'DHL', ups: 'UPS' }

/** UPS commence par « 1Z » + 16 caractères ; tout le reste est traité comme DHL. */
const UPS = /^1Z[0-9A-Z]{16}$/
export const detectCarrier = (n: string): Carrier => (UPS.test(n) ? 'ups' : 'dhl')

/** Numéros de suivi d'un texte collé (lignes, espaces, virgules) : en majuscules, sans doublon.
 *  Une ligne qui forme un numéro UPS une fois les espaces retirés (« 1Z 999 AA1 … ») compte pour un seul numéro. */
export function parseTrackingNumbers(text: string): string[] {
  const clean = (t: string) => t.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
  const out = text
    .split(/[\n,;]+/)
    .flatMap((line) => (UPS.test(clean(line)) ? [clean(line)] : line.split(/\s+/).map(clean)))
    .filter((t) => t.length >= 8 && t.length <= 35 && /\d/.test(t))
  return [...new Set(out)]
}

const MAIL_NAME = /^[a-z0-9]+(?:[._+-][a-z0-9]+)*$/i

/** Webmail d'un fournisseur grand public ; undefined pour un domaine à soi. */
export function webmailOf(domain: string) {
  if (/^(gmail|googlemail)\.com$/i.test(domain)) return GMAIL_URL
  if (/^(outlook|hotmail|live|msn)\./i.test(domain)) return OUTLOOK_URL
  return undefined
}

/** Mot de passe ou clé refusés : inutile de réessayer sans les changer. */
export const isRefusal = (message: string) => /mot de passe|clé resend/i.test(message)

/** Adresses à ajouter depuis une liste collée : complétées par le domaine, sans celles déjà connues. Une entrée invalide refuse toute la liste. */
export function newMails(input: MailInput, mails: { email: string }[], profiles: Pick<Profile, 'identity'>[]): string[] {
  const items = input.emails.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)
  if (!input.domain && items.some((x) => MAIL_NAME.test(x))) throw new Error('Indiquez le domaine à ajouter aux noms sans « @ »')
  const all = items.map((x) => (MAIL_NAME.test(x) ? `${x.toLowerCase()}@${input.domain}` : x))
  const bad = all.filter((x) => !isEmail(x) || x.length > 254)
  if (bad.length) throw new Error(`Adresse invalide : ${bad.slice(0, 3).join(', ').slice(0, 120)}`)
  const seen = new Set([...mails.map((m) => m.email), ...profiles.map((p) => p.identity?.email ?? '')].map((x) => x.toLowerCase()))
  const fresh = all.filter((x) => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()))
  if (!fresh.length) throw new Error("Rien à ajouter : déjà dans la liste ou dans la fiche d'un profil")
  return fresh
}

export const trackingUrl = (p: { carrier: Carrier; number: string }) =>
  p.carrier === 'ups'
    ? `https://www.ups.com/track?loc=fr_FR&tracknum=${encodeURIComponent(p.number)}`
    : `https://www.dhl.com/fr-fr/home/tracking.html?tracking-id=${encodeURIComponent(p.number)}&submit=1`
