import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentType, type ReactNode, type SVGProps } from 'react'
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react'
import { Check, Info, Loader2, X, type LucideIcon } from 'lucide-react'
import * as Flags from 'country-flag-icons/react/3x2'
import type { CardColor } from '../../shared/types'
import { scoreColor, scoreLevel } from '../../shared/score'
import { APP_SHORT, APP_SUFFIX } from '../../shared/brand'
import { onToast, type ToastItem } from './api'

export const EASE = [0.22, 1, 0.36, 1] as const
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const GRADIENTS: Record<CardColor, [string, string]> = {
  blue: ['#4F8BF0', '#2F62C4'],
  violet: ['#8F63EA', '#6A43C4'],
  green: ['#37C46A', '#1F9A50'],
  amber: ['#F2B23A', '#D9861A'],
  pink: ['#E8579F', '#B83A7B'],
  cyan: ['#2BC0D8', '#1591AB'],
  orange: ['#FF8A3D', '#E5531A'],
  indigo: ['#6E6CF0', '#4B48C6'],
  red: ['#FF5A4E', '#D23A2F'],
  lime: ['#9BD645', '#6FAE22'],
}
export const gradient = (c: CardColor) =>
  `linear-gradient(180deg, rgba(255,255,255,.08), rgba(255,255,255,0) 60%), linear-gradient(135deg, ${GRADIENTS[c][0]}, ${GRADIENTS[c][1]})`

// ---------- Boutons ----------

type Variant = 'brand' | 'ghost' | 'white' | 'danger' | 'outline'
const VARIANTS: Record<Variant, string> = {
  brand: 'bg-brand text-white brand-glow hover:bg-brand-hover',
  ghost: 'bg-white/5 text-t1 hover:bg-white/8',
  white: 'bg-white text-[#0B0E14] hover:bg-white/90',
  danger: 'bg-danger text-white hover:brightness-110',
  outline: 'border border-white/10 text-t1 hover:bg-white/5',
}
const SIZES = {
  sm: 'h-7 px-2.5 text-xs gap-1 rounded-lg',
  md: 'h-[34px] px-3.5 text-[13px] gap-1.5 rounded-[10px]',
  lg: 'h-10 px-4 text-[13px] gap-2 rounded-[10px]',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: keyof typeof SIZES
  icon?: LucideIcon
  iconFill?: boolean
  loading?: boolean
}

export function Button({ variant = 'ghost', size = 'md', icon: Icon, iconFill, loading, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  const iconSize = size === 'sm' ? 12 : 14
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center font-semibold whitespace-nowrap select-none transition-[background-color,box-shadow,opacity,filter] duration-150 disabled:opacity-40 disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 size={iconSize} className="animate-spin" />
      ) : Icon ? (
        <Icon size={iconSize} strokeWidth={2.25} fill={iconFill ? 'currentColor' : 'none'} />
      ) : null}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className, ...rest }: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('size-8 grid place-items-center rounded-lg text-t2 hover:text-t1 hover:bg-white/6 transition-colors disabled:opacity-40', className)}
      {...rest}
    >
      <Icon size={15} strokeWidth={1.75} />
    </button>
  )
}

// ---------- Champs ----------

export const inputCls =
  'h-10 w-full rounded-[10px] bg-input border border-white/7 px-3 text-[13px] text-t1 placeholder:text-t3 outline-none transition-[border-color,box-shadow] focus:border-brand focus:shadow-[0_0_0_3px_rgba(255,59,31,0.18)]'

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="block text-[11px] font-medium text-t2 mb-1.5">
        {label}
      </label>
      {children}
      {hint && <div className="text-[11px] text-t3 mt-1.5">{hint}</div>}
    </div>
  )
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40', checked ? 'bg-brand' : 'bg-white/15')}
    >
      <motion.span
        className="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm"
        initial={false}
        animate={{ x: checked ? 16 : 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
      />
    </button>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex p-0.5 rounded-[10px] bg-input border border-white/7">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('h-8 px-3 rounded-lg text-xs font-semibold transition-colors', value === o.value ? 'bg-white/10 text-t1' : 'text-t3 hover:text-t2')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder, icon: Icon }: { value: string; onChange: (v: string) => void; placeholder: string; icon: LucideIcon }) {
  return (
    <div className="relative">
      <Icon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-t3 pointer-events-none" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-[34px] w-[220px] rounded-[10px] bg-input border border-white/7 pl-8.5 pr-3 text-[13px] placeholder:text-t3 outline-none focus:border-white/15"
      />
    </div>
  )
}

// ---------- Petits éléments ----------

export function Chip({ icon: Icon, children, className }: { icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 h-[22px] px-2 rounded-[7px] bg-white/5 text-[11px] font-medium text-t2 tnum', className)}>
      {Icon && <Icon size={10} strokeWidth={2} />}
      {children}
    </span>
  )
}

const FLAGS = Flags as unknown as Record<string, ComponentType<SVGProps<SVGSVGElement> & { title?: string }>>

export function Flag({ code, className }: { code?: string; className?: string }) {
  const F = code ? FLAGS[code.toUpperCase()] : undefined
  return F ? (
    <F className={cx('w-[18px] h-3 rounded-[2px] shrink-0', className)} />
  ) : (
    <span className={cx('inline-block w-[18px] h-3 rounded-[2px] bg-white/10 shrink-0', className)} />
  )
}

/** Contour de la lettre F du logo (viewBox 0 0 100 100). */
export const LOGO_PATH = 'M25 84V16h53v14H40v15h28v14H40v25z'

export function NeonF({ size = 16, stroke = 7, glow = true, className }: { size?: number; stroke?: number; glow?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-hidden
      style={glow ? { filter: 'drop-shadow(0 0 3px #FF3B1F) drop-shadow(0 0 10px rgba(255,59,31,.6))' } : undefined}
    >
      <path d={LOGO_PATH} fill="none" stroke="#FF3B1F" strokeWidth={stroke} strokeLinejoin="round" />
    </svg>
  )
}

export function LogoTile({ size = 28 }: { size?: number }) {
  return (
    <div
      className="grid place-items-center rounded-lg shrink-0"
      style={{ width: size, height: size, background: '#2A0E0A', boxShadow: 'inset 0 0 0 1px rgba(255,59,31,.25)', borderRadius: size * 0.29 }}
    >
      <NeonF size={size * 0.64} stroke={8} />
    </div>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx('font-bold tracking-[-0.01em]', className)}>
      <span className="text-brand">{APP_SHORT}</span> {APP_SUFFIX}
    </span>
  )
}

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-5">
      <div>
        <div className="text-[11px] font-medium text-t3">{eyebrow}</div>
        <h1 className="text-[28px] font-bold tracking-[-0.02em] leading-tight mt-0.5">{title}</h1>
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  )
}

// ---------- Score ----------

export function useCountUp(target: number, durationMs = 900) {
  const reduced = useReducedMotion()
  const from = useRef(reduced ? target : 0)
  const [v, setV] = useState(from.current)
  useEffect(() => {
    if (reduced) {
      from.current = target
      setV(target)
      return
    }
    const ctrl = animate(from.current, target, {
      duration: durationMs / 1000,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (x) => {
        from.current = x
        setV(x)
      },
    })
    return () => ctrl.stop()
  }, [target, durationMs, reduced])
  return v
}

export function ScoreRing({ value, size = 28, stroke = 2.5, onClick, title }: { value: number; size?: number; stroke?: number; onClick?: () => void; title?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} className="relative grid place-items-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#fff"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, Math.max(0, value)) / 100)}
          style={{ transition: 'stroke-dashoffset 300ms ease' }}
        />
      </svg>
      <span className="absolute text-[10px] font-bold text-white tnum">{Math.round(value)}</span>
    </button>
  )
}

export function Gauge({ value, size = 170, stroke = 12 }: { value: number; size?: number; stroke?: number }) {
  const v = useCountUp(value, 1200)
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const color = scoreColor(v)
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0.002, v) / 100)}
          style={{ filter: `drop-shadow(0 0 12px ${scoreColor(v, 0.5)})` }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-[44px] leading-none font-extrabold tnum">{Math.round(v)}</span>
        <span className="mt-2 text-[10px] font-bold tracking-[0.14em]" style={{ color }}>
          {scoreLevel(Math.round(v))}
        </span>
      </div>
    </div>
  )
}

// ---------- Modales ----------

// Modales empilées (profil → « Ajouter un proxy… ») : Échap ne ferme que celle du dessus.
const modalStack: symbol[] = []

export function Modal({ open, onClose, width = 440, labelledBy, children }: { open: boolean; onClose: () => void; width?: number; labelledBy?: string; children: ReactNode }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const me = Symbol()
    modalStack.push(me)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === me) closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      modalStack.splice(modalStack.indexOf(me), 1)
    }
  }, [open])
  const closeOnBackdrop = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose()
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 overflow-y-auto bg-[rgba(5,7,10,0.55)] backdrop-blur-[6px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={closeOnBackdrop}
        >
          <div className="min-h-full grid place-items-center px-6 pt-14 pb-8 pl-[244px]" onMouseDown={closeOnBackdrop}>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              className="relative rounded-[18px] bg-elev border border-white/7 modal-shadow p-[18px]"
              style={{ width }}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.16 } }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {children}
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ModalHeader({ icon: Icon, title, id }: { icon: LucideIcon; title: string; id?: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-4">
      <div className="size-[26px] rounded-lg grid place-items-center bg-brand/15 text-brand">
        <Icon size={14} strokeWidth={2.25} />
      </div>
      <h2 id={id} className="text-[17px] font-[650] tracking-[-0.01em]">
        {title}
      </h2>
    </div>
  )
}

export interface ConfirmOpts { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => unknown }

export function ConfirmDialog({ opts, onClose }: { opts: ConfirmOpts | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal open={!!opts} onClose={onClose} width={400}>
      {opts && (
        <>
          <h2 className="text-base font-[650]">{opts.title}</h2>
          <p className="text-[13px] text-t2 mt-2 leading-relaxed">{opts.message}</p>
          <div className="flex gap-2 justify-end mt-5">
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant={opts.danger ? 'danger' : 'brand'}
              loading={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await opts.onConfirm()
                } finally {
                  setBusy(false)
                  onClose()
                }
              }}
            >
              {opts.confirmLabel}
            </Button>
          </div>
        </>
      )}
    </Modal>
  )
}

// ---------- Notifications ----------

export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([])
  useEffect(
    () =>
      onToast((t) => {
        setItems((xs) => [...xs.slice(-3), t])
        setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 4000)
      }),
    [],
  )
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[320px] pointer-events-none">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24 }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl bg-elev border border-white/8 modal-shadow px-3.5 py-3 text-[13px]"
          >
            <span
              className={cx(
                'mt-0.5 size-4 rounded-full grid place-items-center shrink-0',
                t.level === 'success' ? 'bg-ok/15 text-ok' : t.level === 'error' ? 'bg-danger/15 text-danger' : 'bg-white/10 text-t2',
              )}
            >
              {t.level === 'error' ? <X size={10} strokeWidth={3} /> : t.level === 'success' ? <Check size={10} strokeWidth={3} /> : <Info size={10} strokeWidth={2.5} />}
            </span>
            <span className="leading-snug">{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
