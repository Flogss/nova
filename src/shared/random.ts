/** PRNG déterministe (même graine → même suite). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const randInt = (rng: () => number, min: number, max: number) => min + Math.floor(rng() * (max - min + 1))

export function shuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j] as T, a[i] as T]
  }
  return a
}

/** Graine uint32 absente de `existing`. */
export function uniqueSeed(existing: Iterable<number>, rng: () => number = Math.random): number {
  const used = new Set(existing)
  for (;;) {
    const s = Math.floor(rng() * 0xffffffff) >>> 0
    if (s !== 0 && !used.has(s)) return s
  }
}
