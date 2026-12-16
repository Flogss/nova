import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Loader2, ShieldCheck, X } from 'lucide-react'
import type { LeakStep } from '../../../shared/types'
import { api } from '../api'
import { startStore, useAppState } from '../store'
import { NeonF, cx } from '../ui'

const PLACEHOLDER: LeakStep[] = [
  { key: 'ip', label: 'Adresse IP', value: '', status: 'pending' },
  { key: 'timezone', label: 'Fuseau', value: '', status: 'pending' },
  { key: 'language', label: 'Langue', value: '', status: 'pending' },
  { key: 'webrtc', label: 'WebRTC', value: '', status: 'pending' },
  { key: 'fingerprint', label: 'Empreinte', value: '', status: 'pending' },
]

/** Fenêtre native séparée (300×236) posée sur la fenêtre Chrome : rien n'est injecté dans la page. */
export function FingerprintToast({ profileId }: { profileId: string }) {
  useEffect(() => startStore(), [])
  const state = useAppState()
  const leak = state?.leaks[profileId]
  const [hidden, setHidden] = useState(false)

  // Succès : masquage après 6 s (fondu 300 ms). Échec : le toast reste.
  useEffect(() => {
    if (!leak?.done || !leak.ok) return
    const t = setTimeout(() => setHidden(true), 6000)
    return () => clearTimeout(t)
  }, [leak?.done, leak?.ok])

  const steps = leak?.steps ?? PLACEHOLDER
  return (
    <AnimatePresence onExitComplete={() => window.close()}>
      {!hidden && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={() => setHidden(true)}
          className="w-[300px] h-[236px] rounded-[14px] bg-[#151922] border border-white/8 p-3.5 flex flex-col select-none cursor-default"
        >
          <div className="flex items-center gap-2">
            <NeonF size={18} stroke={8} />
            <span className="text-[13px] font-[650]">Contrôle de l'empreinte</span>
          </div>
          <div className="mt-2.5 space-y-[7px]">
            {steps.map((s) => (
              <div key={s.key} className="flex items-center text-[11px] h-4">
                <span className="text-t3 w-[86px] shrink-0">{s.label}</span>
                <span className={cx('font-semibold truncate', s.status === 'fail' ? 'text-danger' : 'text-white')}>{s.value}</span>
                <span className="ml-auto pl-2">
                  {s.status === 'ok' ? (
                    <motion.span initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="block">
                      <Check size={13} strokeWidth={3} className="text-ok" />
                    </motion.span>
                  ) : s.status === 'fail' ? (
                    <X size={13} strokeWidth={3} className="text-danger" />
                  ) : (
                    <Loader2 size={12} className="animate-spin text-t3" />
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-auto">
            <AnimatePresence>
              {leak?.done &&
                (leak.ok ? (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="h-9 rounded-[10px] border border-ok/30 bg-ok/12 flex items-center justify-center gap-2 text-xs font-[650] text-ok-text"
                  >
                    <ShieldCheck size={14} strokeWidth={2} />
                    Aucune fuite détectée
                  </motion.div>
                ) : (
                  <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="rounded-[10px] border border-danger/40 bg-danger/12 px-2.5 py-2 flex items-center gap-2">
                    <span className="text-xs font-[650] text-danger flex-1 line-clamp-2">Fuite détectée : {leak.failed ?? 'inconnue'}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void api.stopProfile(profileId).finally(() => setHidden(true))
                      }}
                      className="h-6 px-2 rounded-md bg-danger text-white text-[11px] font-semibold shrink-0"
                    >
                      Fermer le profil
                    </button>
                  </motion.div>
                ))}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
