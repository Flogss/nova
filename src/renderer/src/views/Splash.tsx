import { useEffect } from 'react'
import { motion } from 'motion/react'
import { APP_SHORT, APP_SUFFIX, TAGLINE } from '../../../shared/brand'
import { LOGO_PATH } from '../ui'

/** Intro de 1,8 s (néon F, trait lumineux, mot-symbole, accroche). Un clic ou une touche la passe. */
export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1800)
    window.addEventListener('keydown', onDone)
    window.addEventListener('mousedown', onDone)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onDone)
      window.removeEventListener('mousedown', onDone)
    }
  }, [onDone])

  const word = [...`${APP_SHORT} ${APP_SUFFIX}`]
  return (
    <motion.div
      className="fixed inset-0 z-[100] bg-bg0 grid place-items-center select-none drag"
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="absolute size-[520px] rounded-full" style={{ background: 'radial-gradient(circle, rgba(255,59,31,0.18) 0%, transparent 65%)' }} />
      <div className="relative flex flex-col items-center">
        <motion.svg
          viewBox="0 0 100 100"
          width={96}
          height={96}
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0.3, 1, 0.6, 1] }}
          transition={{ duration: 0.6, times: [0, 0.2, 0.35, 0.55, 0.75, 1] }}
          style={{ filter: 'drop-shadow(0 0 6px #FF3B1F) drop-shadow(0 0 22px rgba(255,59,31,0.6))' }}
        >
          <path d={LOGO_PATH} fill="none" stroke="#FF3B1F" strokeWidth={3} strokeLinejoin="round" />
        </motion.svg>
        <motion.div
          className="h-px mt-5"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,90,60,0.6), transparent)' }}
          initial={{ width: 0 }}
          animate={{ width: 420 }}
          transition={{ duration: 0.6, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
        />
        <div className="mt-5 text-[26px] font-bold tracking-[-0.01em]" aria-label={`${APP_SHORT} ${APP_SUFFIX}`}>
          {word.map((ch, i) => (
            <motion.span
              key={i}
              className={i < APP_SHORT.length ? 'text-brand' : 'text-t1'}
              initial={{ opacity: 0, filter: 'blur(6px)' }}
              animate={{ opacity: 1, filter: 'blur(0px)' }}
              transition={{ delay: 0.55 + i * 0.04, duration: 0.25 }}
            >
              {ch === ' ' ? ' ' : ch}
            </motion.span>
          ))}
        </div>
        <div className="mt-2 text-[13px] text-t2">
          {TAGLINE.split(' ').map((w, i) => (
            <motion.span key={i} className="inline-block mr-[0.28em]" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.0 + i * 0.08, duration: 0.25 }}>
              {w}
            </motion.span>
          ))}
        </div>
      </div>
    </motion.div>
  )
}
