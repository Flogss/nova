const nf = new Intl.NumberFormat('fr-FR')
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const dayLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
const hour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const dateShort = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' })
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

/** 18420 → « 18 420 » */
export const fmtInt = (n: number) => nf.format(Math.round(n))
export const fmtMs = (ms?: number) => (ms == null ? '—' : `${Math.round(ms)} ms`)
/** « lun » */
export const dayLabel = (d: Date) => weekday.format(d).replace(/\.$/, '')
/** « jeu. 12 déc. » */
export const fmtDayLong = (d: Date) => dayLong.format(d)
export const fmtDateTime = (iso?: string) => (iso ? dateTime.format(new Date(iso)) : '—')
/** Date d'une ligne de liste : « 14:32 » aujourd'hui, « hier », « lun », « 12 déc. », puis « 12/12/2025 ». */
export function fmtListDate(iso: string, now = new Date()) {
  const d = new Date(iso)
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000)
  if (days <= 0) return hour.format(d)
  if (days === 1) return 'hier'
  if (days < 7) return dayLabel(d)
  return d.getFullYear() === now.getFullYear() ? dayMonth.format(d) : dateShort.format(d)
}
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const plural = (n: number, one: string, many: string) => `${fmtInt(n)} ${n > 1 ? many : one}`
