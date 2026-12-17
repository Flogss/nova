import { Agent, ProxyAgent, fetch, type Dispatcher } from 'undici'
import type { ProxyTestResult, ProxyTestStep, ProxyType } from '../../shared/types'
import { FRAUD_RISKY } from '../../shared/constants'
import { PROXY_TYPE_TILE, proxyLocation } from '../../shared/derive'
import { fmtMs } from '../../shared/format'
import { checkDnsbl } from './dnsbl'
import { lookupFraudScore, lookupIp } from './ipintel'
import { openRelay, type Relay, type Upstream } from './relay'

const STEP_MS = 8000
const TOTAL_MS = 20_000
const LATENCY_URL = 'https://www.gstatic.com/generate_204'

export interface TestOpts {
  provider: 'ip-api' | 'ipapi.is'
  apiKey?: string
  /** Clé IPQualityScore : sans clé, pas de score de fraude. */
  fraudKey?: string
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
 * Test complet via un relais local : géolocalisation (échec = proxy mort), type, latence, listes noires, score de fraude, verdict.
 * Sans amont (`null`) : la connexion directe de l'ordinateur (partage de connexion du téléphone).
 * Chaque étape émet « running » puis « ok »/« fail » pour l'affichage en direct.
 */
export async function runProxyTest(u: Upstream | null, declared: ProxyType, o: TestOpts): Promise<ProxyTestResult> {
  const at = new Date().toISOString()
  const total = AbortSignal.timeout(TOTAL_MS)
  const stepSignal = () => AbortSignal.any([total, AbortSignal.timeout(STEP_MS)])
  const dead = (reason: string): ProxyTestResult => {
    o.emit('verdict', 'fail', 'dead')
    return { at, ok: false, health: 'dead', blacklists: [], reasons: [reason] }
  }

  let relay: Relay | undefined
  if (u) {
    try {
      relay = await openRelay(u)
    } catch (e) {
      return dead(`Relais local impossible : ${errMsg(e)}`)
    }
  }
  const agent = relay ? new ProxyAgent(relay.url) : new Agent()
  try {
    o.emit('geo', 'running')
    let info
    try {
      info = await lookupIp(agent, o.provider, o.apiKey, stepSignal())
    } catch (e) {
      o.emit('geo', 'fail')
      return dead(`${u ? 'Proxy injoignable' : 'Pas de connexion internet'} : ${errMsg(e)}`)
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

    o.emit('fraud', 'running')
    if (!o.fraudKey) o.emit('fraud', 'ok', 'sans clé')
    else {
      try {
        r.fraudScore = await lookupFraudScore(agent, o.fraudKey, info.ip, stepSignal())
        o.emit('fraud', 'ok', `${r.fraudScore} / 100`)
      } catch (e) {
        // Clé refusée, quota épuisé… : on le signale sans rendre le proxy « à risque ».
        o.emit('fraud', 'ok', `indisponible : ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    if (listed.length) r.reasons.push(`IP listée : ${listed.map((b) => b.zone).join(', ')}`)
    if (r.latencyMs != null && r.latencyMs > o.latencyWarnMs) r.reasons.push(`Latence élevée (${fmtMs(r.latencyMs)})`)
    if (r.detectedType === 'datacenter') r.reasons.push('IP de datacenter détectée')
    if (r.fraudScore != null && r.fraudScore >= FRAUD_RISKY) r.reasons.push(`Score de fraude élevé (${r.fraudScore}/100)`)
    if (o.requiredCountry && r.country !== o.requiredCountry) r.reasons.push(`Pays de sortie ${r.country ?? '?'} ≠ ${o.requiredCountry}`)
    r.health = r.reasons.length ? 'risky' : 'healthy'
    o.emit('verdict', 'ok', r.health)
    return r
  } finally {
    await agent.close().catch(() => {})
    await relay?.close().catch(() => {})
  }
}
