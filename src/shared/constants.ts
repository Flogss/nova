// Constantes sans dépendance (importables par le renderer sans embarquer zod).
import type { Settings } from './types'

export const COUNTRY_CODES = ['FR', 'DE', 'GB', 'US', 'IT', 'ES', 'CA', 'CH', 'BE', 'NL', 'PT', 'PL', 'AT', 'IE', 'SE'] as const
export const CARD_COLORS = ['blue', 'violet', 'green', 'amber', 'pink', 'cyan', 'orange', 'indigo', 'red', 'lime'] as const
export const PROXY_TYPES = ['residential', 'mobile', 'isp', 'datacenter'] as const
export const PROXY_PROTOCOLS = ['http', 'https', 'socks5'] as const
export const PROXY_MODES = ['static', 'rotating'] as const
export const FIX_ACTIONS = ['testProxy', 'changeProxy', 'warmup', 'alignSettings', 'disableNoise', 'regenerateFingerprint'] as const

export const DEFAULT_SETTINGS: Settings = {
  noiseDefault: false,
  cookieTargetDefault: 300,
  warmup: { enabled: true, intervalHours: 24, windowStart: 9, windowEnd: 23, maxParallel: 2 },
  ipIntel: { provider: 'ip-api' },
  latencyWarnMs: 400,
}

/** Listes noires DNS interrogées par le test de proxy (tuile « Listes noires »). */
export const DNSBL_ZONES = ['zen.spamhaus.org', 'bl.spamcop.net', 'dnsbl.dronebl.org', 'dnsbl-1.uceprotect.net'] as const

/** Un test de proxy plus récent que ça est réutilisé (vérification avant lancement, contrôles). */
/** Score de fraude IPQualityScore à partir duquel l'IP est jugée suspecte (seuil recommandé par IPQS). */
export const FRAUD_RISKY = 75
export const OUTLOOK_URL = 'https://outlook.live.com/mail/0/'
export const GMAIL_URL = 'https://mail.google.com/mail/'
export const IONOS_URL = 'https://mail.ionos.fr/'
export const PROXY_TEST_TTL_MS = 10 * 60 * 1000
