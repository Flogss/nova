const nf = new Intl.NumberFormat('fr-FR')
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const dayLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

/** 18420 → « 18 420 » */
export const fmtInt = (n: number) => nf.format(Math.round(n))
export const fmtMs = (ms?: number) => (ms == null ? '—' : `${Math.round(ms)} ms`)
/** « lun » */
export const dayLabel = (d: Date) => weekday.format(d).replace(/\.$/, '')
/** « jeu. 12 déc. » */
export const fmtDayLong = (d: Date) => dayLong.format(d)
export const fmtDateTime = (iso?: string) => (iso ? dateTime.format(new Date(iso)) : '—')
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const plural = (n: number, one: string, many: string) => `${fmtInt(n)} ${n > 1 ? many : one}`
