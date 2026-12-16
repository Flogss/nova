import type { DashboardData, Profile, Session } from './types'
import { dayLabel } from './format'

const DAY = 86_400_000

export function recentStatus(p: Profile, running: readonly string[], now: Date): string {
  if (running.includes(p.id)) return 'Lancé'
  if (p.status === 'generating') return `Cookies ${p.cookies.count}/${p.cookies.target}`
  if (p.status === 'warming') return 'Réchauffement…'
  if (p.status === 'error') return 'Erreur'
  if (p.warmup.finishedAt && now.getTime() - new Date(p.warmup.finishedAt).getTime() < DAY) return 'Cookies prêts'
  return 'Prêt'
}

export function computeDashboard(profiles: Profile[], sessions: Session[], running: readonly string[], now = new Date()): DashboardData {
  const scored = profiles.map((p) => p.score ?? 0)
  const kpis = {
    profiles: profiles.length,
    running: running.length,
    avgScore: scored.length ? Math.round(scored.reduce((s, v) => s + v, 0) / scored.length) : 0,
    cookies: profiles.reduce((s, p) => s + p.cookies.count, 0),
  }
  const days = []
  for (let i = 6; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
    const count = sessions.filter((s) => {
      const t = Date.parse(s.startedAt)
      return t >= start.getTime() && t < end.getTime()
    }).length
    days.push({ date: start.toISOString(), label: dayLabel(start), count, today: i === 0 })
  }
  const recent = [...profiles]
    .sort((a, b) => (b.lastActivityAt ?? b.updatedAt).localeCompare(a.lastActivityAt ?? a.updatedAt))
    .slice(0, 8)
    .map((p) => ({ id: p.id, name: p.name, initials: p.initials, color: p.color, status: recentStatus(p, running, now), score: p.score ?? 0 }))
  return { kpis, days, recent }
}
