import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Gauge as GaugeIcon, Play, X } from 'lucide-react'
import type { AppState, ScoreBreakdown, ScoreCriterion } from '../../../shared/types'
import { api, run } from '../api'
import { Button, EASE, Gauge, IconButton } from '../ui'

interface Props { id: string | null; state: AppState; onClose: () => void; onLaunch: (id: string, rect: DOMRect) => void }

export function ScorePanel({ id, state, onClose, onLaunch }: Props) {
  const p = id ? state.profiles.find((x) => x.id === id) : undefined
  const [score, setScore] = useState<ScoreBreakdown | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)

  useEffect(() => {
    setScore(null)
    setOpenKey(null)
  }, [id])

  useEffect(() => {
    if (!id) return
    let alive = true
    void api.getScore(id).then((s) => {
      if (alive) setScore(s)
    })
    return () => {
      alive = false
    }
  }, [id, p?.score, p?.updatedAt])

  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, onClose])

  const running = p ? state.running.includes(p.id) : false
  return (
    <AnimatePresence>
      {p && (
        <>
          <motion.div key="veil" className="absolute inset-0 z-20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose} />
          <motion.aside
            key="panel"
            className="absolute z-30 top-4 right-4 bottom-4 w-[340px] rounded-[18px] bg-elev border border-white/7 modal-shadow flex flex-col overflow-hidden"
            initial={{ x: 24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 24, opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE }}
          >
            <div className="px-[18px] pt-[18px] flex items-start gap-2">
              <GaugeIcon size={16} className="text-t2 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-[15px] font-[650] leading-tight">Score de confiance</h2>
                <p className="text-[11px] text-t3 mt-0.5 leading-snug">{p.name} · ce qu'un site anti-fraude peut juger</p>
              </div>
              <IconButton icon={X} label="Fermer" onClick={onClose} className="ml-auto -mr-2 -mt-1.5" />
            </div>
            <div className="flex-1 overflow-y-auto px-[18px] pb-4">
              <div className="flex justify-center py-5">{score ? <Gauge key={p.id} value={score.total} size={190} /> : <div className="h-[190px]" />}</div>
              <div className="space-y-3">
                {score?.criteria.map((c, i) => (
                  <CriterionRow
                    key={c.key}
                    c={c}
                    delay={0.11 * (i + 1)}
                    open={openKey === c.key}
                    onToggle={() => setOpenKey((k) => (k === c.key ? null : c.key))}
                    onFix={() => {
                      if (c.fix) void run(api.applyFix(p.id, c.fix))
                    }}
                  />
                ))}
              </div>
            </div>
            <div className="p-4 pt-3 border-t border-white/6">
              <Button
                variant="brand"
                size="lg"
                icon={Play}
                iconFill
                className="w-full"
                disabled={running}
                onClick={(e) => {
                  // Comme dans la vidéo : le panneau se ferme et la vérification s'ancre sur le bouton de la carte.
                  const card = document.querySelector<HTMLElement>(`[data-launch="${p.id}"]`)
                  const rect = (card ?? e.currentTarget).getBoundingClientRect()
                  onClose()
                  onLaunch(p.id, rect)
                }}
              >
                Lancer
              </Button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

function CriterionRow({ c, delay, open, onToggle, onFix }: { c: ScoreCriterion; delay: number; open: boolean; onToggle: () => void; onFix: () => void }) {
  const ratio = c.max ? c.points / c.max : 0
  const color = ratio >= 0.6 ? 'var(--color-ok)' : ratio >= 0.35 ? 'var(--color-warn)' : 'var(--color-danger)'
  const clickable = ratio < 1 && c.hints.length > 0
  return (
    <div>
      <button type="button" disabled={!clickable} onClick={onToggle} className="w-full text-left disabled:cursor-default">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">{c.label}</span>
          <span className="text-[11px] text-t3 tnum">
            {c.points} / {c.max}
          </span>
        </div>
        <div className="mt-1.5 h-1 rounded-full bg-white/6 overflow-hidden">
          <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${ratio * 100}%` }} transition={{ duration: 0.9, delay, ease: EASE }} />
        </div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <ul className="pt-2 space-y-1">
              {c.hints.map((h) => (
                <li key={h} className="text-[11px] text-t2 leading-snug">
                  {h}
                </li>
              ))}
            </ul>
            {c.fix && (
              <button type="button" onClick={onFix} className="mt-1.5 text-[11px] font-semibold text-brand hover:text-brand-hover">
                Corriger
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
