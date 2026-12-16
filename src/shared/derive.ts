import type { CardColor, ProxyMode, ProxyTestResult, ProxyType } from './types'
import { CARD_COLORS } from './constants'
import { countryName } from './countries'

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
