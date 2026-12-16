import { ProxyAgent, fetch, type Dispatcher } from 'undici'
import type { ProxyTestResult, ProxyTestStep, ProxyType } from '../../shared/types'
import { PROXY_TYPE_TILE, proxyLocation } from '../../shared/derive'
import { fmtMs } from '../../shared/format'
import { checkDnsbl } from './dnsbl'
import { lookupIp } from './ipintel'
import { openRelay, type Upstream } from './relay'

const STEP_MS = 8000
const TOTAL_MS = 20_000
const LATENCY_URL = 'https://www.gstatic.com/generate_204'

export interface TestOpts {
  provider: 'ip-api' | 'ipapi.is'
  apiKey?: string
  latencyWarnMs: number
  /** Pays attendu (profil ou site cible) : un autre pays rend le proxy « risqué ». */
  requiredCountry?: string
  emit: (step: ProxyTestStep, status: 'running' | 'ok' | 'fail', value?: string) => void
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Type réel : mobile et datacenter viennent du service IP ; sinon résidentiel, ou ISP si déclaré ISP. */
export const detectType = (info: { mobile?: boolean; hosting?: boolean }, declared: ProxyType): ProxyType =>
  info.mobile ? 'mobile' : info.hosting ? 'datacenter' : declared === 'isp' ? 'isp' : 'residential'

/** Médiane de 3 requêtes après 1 requête d'échauffement (tunnel + TLS déjà établis). */
async function measureLatency(agent: Dispatcher, signal: AbortSignal): Promise<number> {
  const once = async () => {
    const t = performance.now()
    const res = await fetch(LATENCY_URL, { dispatcher: agent, signal })
    await res.arrayBuffer()
    return performance.now() - t
  }
  await once()
  const xs = [await once(), await once(), await once()].sort((a, b) => a - b)
  return Math.round(xs[1])
}

/**
 * Test complet via un relais local : géolocalisation (échec = proxy mort), type, latence, listes noires, verdict.
 * Chaque étape émet « running » puis « ok »/« fail » pour l'affichage en direct.
 */
export async function runProxyTest(u: Upstream, declared: ProxyType, o: TestOpts): Promise<ProxyTestResult> {
  const at = new Date().toISOString()
  const total = AbortSignal.timeout(TOTAL_MS)
  const stepSignal = () => AbortSignal.any([total, AbortSignal.timeout(STEP_MS)])
  const dead = (reason: string): ProxyTestResult => {
    o.emit('verdict', 'fail', 'dead')
    return { at, ok: false, health: 'dead', blacklists: [], reasons: [reason] }
  }

  let relay
  try {
    relay = await openRelay(u)
  } catch (e) {
    return dead(`Relais local impossible : ${errMsg(e)}`)
  }
  const agent = new ProxyAgent(relay.url)
  try {
    o.emit('geo', 'running')
    let info
    try {
      info = await lookupIp(agent, o.provider, o.apiKey, stepSignal())
    } catch (e) {
      o.emit('geo', 'fail')
      return dead(`Proxy injoignable : ${errMsg(e)}`)
    }
    const r: ProxyTestResult = {
      at, ok: true, health: 'healthy',
      exitIp: info.ip, country: info.country, countryName: info.countryName, city: info.city, timezone: info.timezone,
      lat: info.lat, lon: info.lon, asn: info.asn, isp: info.isp, flaggedAsProxy: info.proxy,
      blacklists: [], reasons: [],
    }
    o.emit('geo', 'ok', proxyLocation(r))

    o.emit('type', 'running')
    r.detectedType = detectType(info, declared)
    o.emit('type', 'ok', PROXY_TYPE_TILE[r.detectedType])

    o.emit('latency', 'running')
    try {
      r.latencyMs = await measureLatency(agent, stepSignal())
      o.emit('latency', 'ok', fmtMs(r.latencyMs))
    } catch {
      o.emit('latency', 'fail')
      r.reasons.push('Latence non mesurée (délai dépassé)')
    }

    o.emit('blacklists', 'running')
    r.blacklists = await checkDnsbl(info.ip)
    const verified = r.blacklists.filter((b) => b.listed !== null)
    const listed = verified.filter((b) => b.listed)
    o.emit('blacklists', 'ok', `${listed.length} / ${verified.length}`)

    if (listed.length) r.reasons.push(`IP listée : ${listed.map((b) => b.zone).join(', ')}`)
    if (r.latencyMs != null && r.latencyMs > o.latencyWarnMs) r.reasons.push(`Latence élevée (${fmtMs(r.latencyMs)})`)
    if (r.detectedType === 'datacenter') r.reasons.push('IP de datacenter détectée')
    if (o.requiredCountry && r.country !== o.requiredCountry) r.reasons.push(`Pays de sortie ${r.country ?? '?'} ≠ ${o.requiredCountry}`)
    r.health = r.reasons.length ? 'risky' : 'healthy'
    o.emit('verdict', 'ok', r.health)
    return r
  } finally {
    await agent.close().catch(() => {})
    await relay.close().catch(() => {})
  }
}
