import { motion } from 'motion/react'
import { BarChart3, Folder, Globe, Minus, Settings, Square, Users, X, type LucideIcon } from 'lucide-react'
import type { AppState } from '../../shared/types'
import { APP_NAME } from '../../shared/brand'
import { LogoTile, NeonF, Wordmark, cx } from './ui'

export type View = 'dashboard' | 'profiles' | 'proxies' | 'groups' | 'settings'

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
  { id: 'profiles', label: 'Profils', icon: Users },
  { id: 'proxies', label: 'Proxys', icon: Globe },
  { id: 'groups', label: 'Groupes', icon: Folder },
  { id: 'settings', label: 'Réglages', icon: Settings },
]

const isMac = navigator.userAgent.includes('Mac')

export function TitleBar() {
  // Electron : feux tricolores (macOS) ou boutons natifs en overlay (Windows). Démo web : boutons dessinés.
  const macInset = isMac && !__WEB_DEMO__
  return (
    <div className={cx('drag h-9 shrink-0 flex items-center gap-2 bg-side border-b border-white/5 pr-3', macInset ? 'pl-[78px]' : 'pl-3.5')}>
      <NeonF size={14} stroke={9} glow={false} />
      <span className="text-xs text-t3">{APP_NAME}</span>
      {__WEB_DEMO__ && (
        <div className="ml-auto flex items-center gap-5 text-t3 pr-1" aria-hidden>
          <Minus size={14} />
          <Square size={11} />
          <X size={14} />
        </div>
      )}
    </div>
  )
}

export function Sidebar({ view, onNavigate, state }: { view: View; onNavigate: (v: View) => void; state: AppState }) {
  const counts: Partial<Record<View, number>> = { profiles: state.profiles.length, proxies: state.proxies.length }
  const { used, max, plan } = state.license
  return (
    <aside className="w-[220px] shrink-0 flex flex-col bg-side border-r border-white/7 px-3 pb-3">
      <div className="flex items-center gap-2.5 h-[60px] px-1.5">
        <LogoTile />
        <Wordmark className="text-[15px]" />
      </div>
      <nav className="mt-1 flex flex-col gap-0.5">
        {NAV.map((n) => {
          const active = n.id === view
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => onNavigate(n.id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'h-9 px-2.5 rounded-[10px] flex items-center gap-2.5 text-[13px] font-medium transition-colors',
                active ? 'bg-white/6 text-white' : 'text-t2 hover:bg-white/3 hover:text-t1',
              )}
            >
              <n.icon size={16} strokeWidth={1.75} className={active ? 'text-brand' : undefined} />
              <span>{n.label}</span>
              {counts[n.id] != null && <span className="ml-auto text-[11px] text-t3 tnum">{counts[n.id]}</span>}
            </button>
          )
        })}
      </nav>
      <div className="mt-auto rounded-xl bg-card px-3 py-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-t3">Licence {plan}</span>
          <span className="font-semibold text-t1 tnum">
            {used} / {max}
          </span>
        </div>
        <div className="mt-2 h-[3px] rounded-full bg-white/8 overflow-hidden">
          <motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
        </div>
      </div>
    </aside>
  )
}
