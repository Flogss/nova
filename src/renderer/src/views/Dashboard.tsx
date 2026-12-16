import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { BarChart3, Cookie, Gauge as GaugeIcon, Play, Users, type LucideIcon } from 'lucide-react'
import type { AppState, DashboardData } from '../../../shared/types'
import { fmtDayLong, fmtInt, plural } from '../../../shared/format'
import { scoreColor } from '../../../shared/score'
import { api } from '../api'
import { EASE, PageHeader, gradient, useCountUp } from '../ui'

export function DashboardView({ state, onOpenProfile }: { state: AppState; onOpenProfile: (id: string) => void }) {
  const [data, setData] = useState<DashboardData | null>(null)

  // L'état est poussé souvent (génération, réchauffement) : on regroupe les rafraîchissements.
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      void api.getDashboard().then((d) => {
        if (alive) setData(d)
      })
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [state])

  return (
    <>
      <PageHeader eyebrow="Vue d'ensemble" title="Tableau de bord" />
      <div className="grid grid-cols-4 gap-3">
        <Kpi icon={Users} label="Profils" value={data?.kpis.profiles} />
        <Kpi icon={Play} label="Lancés" value={data?.kpis.running} />
        <Kpi icon={GaugeIcon} label="Score moyen" value={data?.kpis.avgScore} />
        <Kpi icon={Cookie} label="Cookies" value={data?.kpis.cookies} />
      </div>
      <div className="grid grid-cols-[1.65fr_1fr] gap-3 mt-3">
        <section className="rounded-[14px] bg-card border border-white/7 card-shadow p-4">
          <CardTitle icon={BarChart3} title="Sessions par jour" right="7 derniers jours" />
          <Bars data={data} />
        </section>
        <section className="rounded-[14px] bg-card border border-white/7 card-shadow p-4">
          <CardTitle icon={Users} title="Profils récents" right="score" />
          <div className="mt-2">
            {data?.recent.length === 0 && <p className="text-xs text-t3 py-6 text-center">Aucun profil pour l'instant</p>}
            {data?.recent.map((r, i) => (
              <motion.button
                key={r.id}
                type="button"
                onClick={() => onOpenProfile(r.id)}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 * i, duration: 0.25 }}
                className="w-full h-11 flex items-center gap-2.5 px-1.5 -mx-1.5 rounded-lg hover:bg-white/4 text-left"
              >
                <span className="size-[26px] rounded-[7px] grid place-items-center text-[10px] font-bold text-white shrink-0" style={{ background: gradient(r.color) }}>
                  {r.initials}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{r.name}</span>
                  <span className="block text-[10px] text-t3 truncate">{r.status}</span>
                </span>
                <span className="ml-auto text-[13px] font-bold tnum" style={{ color: scoreColor(r.score) }}>
                  {r.score}
                </span>
              </motion.button>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}

function CardTitle({ icon: Icon, title, right }: { icon: LucideIcon; title: string; right: string }) {
  return (
    <div className="flex items-center gap-2">
      <Icon size={15} className="text-t2" />
      <h2 className="text-[13px] font-semibold">{title}</h2>
      <span className="ml-auto text-[11px] text-t3">{right}</span>
    </div>
  )
}

function Kpi({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value?: number }) {
  const v = useCountUp(value ?? 0, 900)
  return (
    <div className="h-[84px] rounded-[14px] bg-card border border-white/7 card-shadow p-3.5 flex flex-col justify-between">
      <div className="flex items-center gap-1.5 text-[11px] text-t3">
        <Icon size={14} />
        {label}
      </div>
      <div className="text-[34px] leading-none font-bold tnum">{value == null ? '—' : fmtInt(v)}</div>
    </div>
  )
}

function Bars({ data }: { data: DashboardData | null }) {
  const days = data?.days ?? []
  const max = Math.max(1, ...days.map((d) => d.count))
  return (
    <div className="h-[260px] flex items-stretch gap-2 mt-3">
      {days.map((d, i) => (
        <div key={d.date} className="flex-1 flex flex-col items-center gap-2">
          <div className="group relative flex-1 w-full flex items-end justify-center">
            <motion.div
              className="relative w-[70%] rounded-t-[3px]"
              style={{ background: d.today ? 'var(--color-brand)' : '#E9EAEE', boxShadow: d.today ? '0 0 22px rgba(255,59,31,.45)' : undefined }}
              initial={{ height: 0 }}
              animate={{ height: `${Math.max(d.count ? 2 : 0, (d.count / max) * 100)}%` }}
              transition={{ duration: 0.7, delay: 0.06 * i, ease: EASE }}
            >
              <span className="pointer-events-none absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-elev border border-white/10 px-2 py-1 text-[11px] text-t1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                {fmtDayLong(new Date(d.date))} · {plural(d.count, 'session', 'sessions')}
              </span>
            </motion.div>
          </div>
          <span className={d.today ? 'text-[11px] text-t1 font-semibold' : 'text-[11px] text-t3'}>{d.label}</span>
        </div>
      ))}
    </div>
  )
}
