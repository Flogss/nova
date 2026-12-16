import type { ProxyProtocol } from './types'

export interface ParsedProxy { protocol?: ProxyProtocol; host: string; port: number; username?: string; password?: string }
export type ParseResult = { ok: true; value: ParsedProxy } | { ok: false; reason: string }

const HOST_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|(?:[A-Za-z0-9-]+\.)*[A-Za-z0-9-]+)$/
const DEFAULT_PORT: Record<ProxyProtocol, number> = { http: 80, https: 443, socks5: 1080 }

function mapScheme(s: string): ProxyProtocol | undefined {
  if (s === 'http' || s === 'https') return s
  if (s === 'socks5' || s === 'socks5h' || s === 'socks') return 'socks5'
  return undefined
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

function finish(v: ParsedProxy): ParseResult {
  if (!v.host || !HOST_RE.test(v.host)) return { ok: false, reason: 'Hôte invalide' }
  if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) return { ok: false, reason: 'Port invalide' }
  return { ok: true, value: { ...v, username: v.username || undefined, password: v.password || undefined } }
}

/**
 * Formats acceptés : hôte:port · hôte:port:utilisateur:motdepasse · utilisateur:motdepasse@hôte:port
 * · socks5://… · http://… · https://…
 */
export function parseProxyLine(raw: string): ParseResult {
  const line = raw.trim()
  if (!line) return { ok: false, reason: 'Ligne vide' }
  const scheme = /^([a-z0-9]+):\/\//i.exec(line)?.[1]?.toLowerCase()
  if (scheme || line.includes('@')) {
    const protocol = scheme ? mapScheme(scheme) : undefined
    if (scheme && !protocol) return { ok: false, reason: `Protocole « ${scheme} » non pris en charge` }
    let u: URL
    try {
      u = new URL(scheme ? line : `http://${line}`)
    } catch {
      return { ok: false, reason: 'Format non reconnu' }
    }
    // Sans port explicite, URL renvoie '' : port par défaut du schéma, sinon manquant.
    const port = u.port ? Number(u.port) : protocol ? DEFAULT_PORT[protocol] : NaN
    return finish({ protocol, host: u.hostname, port, username: decode(u.username), password: decode(u.password) })
  }
  const parts = line.split(':')
  if (parts.length === 2) return finish({ host: parts[0] ?? '', port: Number(parts[1]) })
  if (parts.length >= 4) return finish({ host: parts[0] ?? '', port: Number(parts[1]), username: parts[2], password: parts.slice(3).join(':') })
  return { ok: false, reason: 'Format non reconnu' }
}

export function parseProxyList(text: string): { items: (ParsedProxy & { line: number })[]; errors: { line: number; reason: string }[] } {
  const items: (ParsedProxy & { line: number })[] = []
  const errors: { line: number; reason: string }[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = raw.trim()
    if (!l || l.startsWith('#')) return
    const r = parseProxyLine(l)
    if (r.ok) items.push({ ...r.value, line: i + 1 })
    else errors.push({ line: i + 1, reason: r.reason })
  })
  return { items, errors }
}
