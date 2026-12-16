import type { Profile, Settings } from '../../shared/types'
import { mulberry32 } from '../../shared/random'

const HOUR = 3_600_000

/** Heure locale (0-23) dans un fuseau donné. */
export const hourIn = (timeZone: string, d: Date) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(d))

/** [début, fin) ; une plage qui passe minuit (22 → 6) est acceptée. */
export const inWindow = (h: number, start: number, end: number) => (start <= end ? h >= start && h < end : h >= start || h < end)

/**
 * Profils à réchauffer maintenant, du plus ancien passage au plus récent, dans la limite des places libres.
 * La variation de 0 à 20 % de l'intervalle est fixe pour un profil et un passage donnés (pas de nouveau tirage chaque minute).
 */
export function pickWarmups(profiles: Profile[], w: Settings['warmup'], active: number, busy: (id: string) => boolean, now = new Date()): Profile[] {
  const slots = w.maxParallel - active
  if (!w.enabled || slots <= 0) return []
  const last = (p: Profile) => Date.parse(p.warmup.lastAt ?? p.createdAt)
  return profiles
    .filter((p) => p.warmup.enabled && p.status === 'ready' && !busy(p.id))
    .filter((p) => now.getTime() - last(p) >= w.intervalHours * HOUR * (1 + 0.2 * mulberry32((p.fingerprint.seed ^ last(p)) >>> 0)()))
    .filter((p) => inWindow(hourIn(p.timezone, now), w.windowStart, w.windowEnd))
    .sort((a, b) => last(a) - last(b))
    .slice(0, slots)
}

/** Un tour toutes les 60 s tant que l'app est ouverte ; renvoie la fonction d'arrêt. */
export function startScheduler(tick: () => void, everyMs = 60_000): () => void {
  const timer = setInterval(tick, everyMs)
  return () => clearInterval(timer)
}
