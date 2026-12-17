import { BarChart3, Folder, Globe, Mail, Minus, Package, Settings, Square, Users, X, type LucideIcon } from 'lucide-react'
import type { AppState } from '../../shared/types'
import { APP_NAME } from '../../shared/brand'
import { LogoTile, NeonF, Wordmark, cx } from './ui'

export type View = 'dashboard' | 'profiles' | 'proxies' | 'groups' | 'mail' | 'parcels' | 'settings'

const NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
  { id: 'profiles', label: 'Profils', icon: Users },
  { id: 'proxies', label: 'Proxys', icon: Globe },
  { id: 'groups', label: 'Groupes', icon: Folder },
  { id: 'mail', label: 'Mail', icon: Mail },
  { id: 'parcels', label: 'Suivi', icon: Package },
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
  const counts: Partial<Record<View, number>> = {
    profiles: state.profiles.length,
    proxies: state.proxies.length,
    mail: state.profiles.filter((p) => p.identity?.email).length + state.mails.length,
    parcels: state.parcels.length,
  }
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
    </aside>
  )
}
