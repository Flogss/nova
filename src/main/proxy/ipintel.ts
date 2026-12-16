import { fetch, type Dispatcher } from 'undici'
import { z } from 'zod'

export interface IpInfo {
  ip: string
  country?: string
  countryName?: string
  city?: string
  timezone?: string
  lat?: number
  lon?: number
  asn?: string
  isp?: string
  mobile?: boolean
  hosting?: boolean
  proxy?: boolean
}

const IpApiZ = z.looseObject({
  status: z.string(),
  message: z.string().optional(),
  query: z.string(),
  countryCode: z.string().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  timezone: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  isp: z.string().optional(),
  as: z.string().optional(),
  mobile: z.boolean().optional(),
  proxy: z.boolean().optional(),
  hosting: z.boolean().optional(),
})

// Format complet d'api.ipapi.is (avec clé), d'après sa doc développeur ; schéma permissif (le service peut en ajouter).
const IpapiIsZ = z.looseObject({
  ip: z.string(),
  is_mobile: z.boolean().optional(),
  is_datacenter: z.boolean().optional(),
  is_proxy: z.boolean().optional(),
  is_vpn: z.boolean().optional(),
  location: z.looseObject({
    country_code: z.string().optional(),
    country: z.string().optional(),
    city: z.string().optional(),
    timezone: z.string().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  }).optional(),
  asn: z.looseObject({ asn: z.number().optional(), org: z.string().optional() }).optional(),
  company: z.looseObject({ name: z.string().optional() }).optional(),
})

const FIELDS = 'status,message,country,countryCode,city,lat,lon,timezone,isp,org,as,mobile,proxy,hosting,query'

/** Géolocalisation de l'IP de sortie, appelée À TRAVERS le relais (dispatcher). */
export async function lookupIp(dispatcher: Dispatcher, provider: 'ip-api' | 'ipapi.is', apiKey: string | undefined, signal: AbortSignal): Promise<IpInfo> {
  // Sans clé, ipapi.is répond en format réduit (ni code pays ni drapeaux datacenter/mobile) : on passe alors par ip-api.
  if (provider === 'ipapi.is' && apiKey) {
    const url = `https://api.ipapi.is/?key=${encodeURIComponent(apiKey)}`
    const r = IpapiIsZ.parse(await (await fetch(url, { dispatcher, signal })).json())
    return {
      ip: r.ip,
      country: r.location?.country_code?.toUpperCase(),
      countryName: undefined,
      city: r.location?.city,
      timezone: r.location?.timezone,
      lat: r.location?.latitude,
      lon: r.location?.longitude,
      asn: r.asn?.asn != null ? `AS${r.asn.asn}` : undefined,
      isp: r.company?.name ?? r.asn?.org,
      mobile: r.is_mobile,
      hosting: r.is_datacenter,
      proxy: r.is_proxy || r.is_vpn,
    }
  }
  // ip-api gratuit : HTTP seulement ; l'offre payante (clé) passe en HTTPS.
  const url = apiKey ? `https://pro.ip-api.com/json/?key=${encodeURIComponent(apiKey)}&fields=${FIELDS}` : `http://ip-api.com/json/?fields=${FIELDS}`
  const r = IpApiZ.parse(await (await fetch(url, { dispatcher, signal })).json())
  if (r.status !== 'success') throw new Error(r.message ?? 'Service de géolocalisation indisponible')
  return {
    ip: r.query,
    country: r.countryCode?.toUpperCase(),
    city: r.city,
    timezone: r.timezone,
    lat: r.lat,
    lon: r.lon,
    asn: r.as?.split(' ')[0],
    isp: r.isp,
    mobile: r.mobile,
    hosting: r.hosting,
    proxy: r.proxy,
  }
}

const IpqsZ = z.looseObject({ success: z.boolean().optional(), message: z.string().optional(), fraud_score: z.number().optional() })

/** Score de fraude IPQualityScore (0–100) d'une IP, appelé à travers le relais du proxy testé. */
export async function lookupFraudScore(dispatcher: Dispatcher, key: string, ip: string, signal: AbortSignal): Promise<number> {
  const url = `https://ipqualityscore.com/api/json/ip/${encodeURIComponent(key)}/${encodeURIComponent(ip)}?strictness=1&allow_public_access_points=true`
  const r = IpqsZ.parse(await (await fetch(url, { dispatcher, signal })).json())
  if (r.success === false || r.fraud_score == null) throw new Error(r.message || 'IPQualityScore indisponible')
  return r.fraud_score
}
