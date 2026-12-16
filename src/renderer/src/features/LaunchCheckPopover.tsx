import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Loader2, X } from 'lucide-react'
import type { AppState, LaunchCheck } from '../../../shared/types'
import { expectedChecks } from '../../../shared/profile'
import { api, errMsg, run, toast } from '../api'
import { useAppEvent } from '../store'
import { Button, cx } from '../ui'

export interface LaunchTarget { id: string; rect: DOMRect }

const W = 420
const H = 372 // hauteur approximative, seulement pour choisir dessus/dessous

export function LaunchCheckPopover({ target, state, onClose }: { target: LaunchTarget | null; state: AppState; onClose: () => void }) {
  return (
    <AnimatePresence>
      {target && <Inner key={`${target.id}-${target.rect.top}-${target.rect.left}`} target={target} state={state} onClose={onClose} />}
    </AnimatePresence>
  )
}

function position(rect: DOMRect): { left: number; top?: number; bottom?: number } {
  // Comme dans la vidéo : au-dessus du bouton « Lancer », aligné sur son bord droit ; dessous s'il manque de place.
  const left = Math.max(236, Math.min(rect.right - W, window.innerWidth - W - 16))
  if (rect.top - 12 - H >= 52) return { left, bottom: window.innerHeight - rect.top + 12 }
  return { left, top: Math.max(52, Math.min(rect.bottom + 12, window.innerHeight - H - 16)) }
}

function Inner({ target, state, onClose }: { target: LaunchTarget; state: AppState; onClose: () => void }) {
  const { id } = target
  const p = state.profiles.find((x) => x.id === id)
  const proxy = p?.proxyId ? state.proxies.find((x) => x.id === p.proxyId) : undefined
  const [checks, setChecks] = useState<LaunchCheck[]>(() => (p ? expectedChecks(p, proxy, state.engine) : []))
  const [phase, setPhase] = useState<'running' | 'ok' | 'fail'>('running')
  const [attempt, setAttempt] = useState(0)
  const [pos] = useState(() => position(target.rect))

  useAppEvent((e) => {
    if (e.type === 'launch-check' && e.id === id) setChecks((cs) => cs.map((c) => (c.key === e.check.key ? e.check : c)))
  })

  useEffect(() => {
    let alive = true
    setPhase('running')
    api
      .launchProfile(id)
      .then((r) => {
        if (!alive) return
        setChecks(r.checks)
        if (r.launched) {
          setPhase('ok')
          setTimeout(onClose, 500)
        } else setPhase('fail')
      })
      .catch((e) => {
        if (!alive) return
        toast('error', errMsg(e))
        setPhase('fail')
      })
    return () => {
      alive = false
    }
    // Relancer seulement sur « Corriger ».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt])

  if (!p) return null
  const failed = checks.find((c) => c.status === 'fail')

  return (
    <>
      <motion.div className="fixed inset-0 z-40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose} />
      <motion.div
        role="dialog"
        aria-label="Vérification avant lancement"
        className="fixed z-50 rounded-2xl bg-elev border border-white/7 modal-shadow p-4"
        style={{ width: W, ...pos }}
        initial={{ opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2 }}
      >
        <h3 className="text-[15px] font-[650]">Vérification avant lancement</h3>
        <p className="text-[11px] text-t3 mt-0.5">{p.name} · rien ne part tant que tout n'est pas vert</p>
        <div className="mt-3">
          {checks.map((c) => (
            <div
              key={c.key}
              className={cx('flex items-center h-[34px] border-b border-white/5 last:border-0 transition-opacity duration-300', c.status === 'pending' && 'opacity-35')}
            >
              <span className="w-[130px] shrink-0 text-[13px] font-semibold">{c.label}</span>
              <span className={cx('text-[13px] truncate', c.status === 'fail' ? 'text-danger' : c.status === 'running' ? 'text-t1' : 'text-t2')} title={c.value}>
                {c.value}
              </span>
              <span className="ml-auto pl-2">
                <StatusDot status={c.status} />
              </span>
            </div>
          ))}
        </div>
        {phase === 'fail' && failed && (
          <div className="mt-3">
            {failed.detail && <p className="text-[11px] text-danger leading-snug">{failed.detail}</p>}
            <div className="flex gap-2 mt-2.5">
              {failed.fix && (
                <Button
                  size="sm"
                  variant="brand"
                  onClick={async () => {
                    const fix = failed.fix
                    if (!fix) return
                    await run(api.applyFix(id, fix))
                    if (fix === 'changeProxy') onClose()
                    else setAttempt((a) => a + 1)
                  }}
                >
                  Corriger
                </Button>
              )}
              <Button size="sm" onClick={onClose}>
                Fermer
              </Button>
            </div>
          </div>
        )}
      </motion.div>
    </>
  )
}

function StatusDot({ status }: { status: LaunchCheck['status'] }) {
  if (status === 'running') return <Loader2 size={16} className="animate-spin text-t2" />
  if (status === 'ok')
    return (
      <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="size-5 rounded-full grid place-items-center bg-ok/15 text-ok">
        <Check size={12} strokeWidth={3} />
      </motion.span>
    )
  if (status === 'fail')
    return (
      <span className="size-5 rounded-full grid place-items-center bg-danger/15 text-danger">
        <X size={12} strokeWidth={3} />
      </span>
    )
  return <span className="block size-5" />
}
