import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Cookie, Globe, IdCard, Moon, Play, Plus, Search, Sun, X } from 'lucide-react'
import type { AppState, Profile, PublicProxy } from '../../../shared/types'
import { proxyLabel } from '../../../shared/derive'
import { chromeLook } from '../../../shared/profile'
import { api } from '../api'
import { Button, Chip, EASE, IconButton, LogoTile, PageHeader, ScoreRing, SearchInput, cx, gradient } from '../ui'

interface Props {
  state: AppState
  groupId: string | null
  onClearGroup: () => void
  onNew: () => void
  onScore: (id: string) => void
  onLaunch: (id: string, rect: DOMRect) => void
  onEdit: (id: string) => void
  onSheet: (id: string) => void
}

export function ProfilesView({ state, groupId, onClearGroup, onNew, onScore, onLaunch, onEdit, onSheet }: Props) {
  const [q, setQ] = useState('')
  const proxies = useMemo(() => new Map(state.proxies.map((p) => [p.id, p])), [state.proxies])
  const group = groupId ? state.groups.find((g) => g.id === groupId) : undefined
  const needle = q.trim().toLowerCase()
  const list = state.profiles
    .filter((p) => !groupId || p.groupId === groupId)
    .filter((p) => {
      if (!needle) return true
      const px = p.proxyId ? proxies.get(p.proxyId) : undefined
      return [p.name, p.targetSite ?? '', p.country, px ? proxyLabel(px) : ''].some((s) => s.toLowerCase().includes(needle))
    })

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Profils">
        <SearchInput value={q} onChange={setQ} placeholder="Rechercher un profil" icon={Search} />
        <Button variant="brand" icon={Plus} onClick={onNew}>
          Nouveau profil
        </Button>
      </PageHeader>

      {group && (
        <div className="-mt-2 mb-4">
          <button type="button" onClick={onClearGroup} className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-white/6 text-[11px] text-t2 hover:text-t1">
            Groupe : {group.name}
            <X size={11} />
          </button>
        </div>
      )}

      {state.profiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center py-24">
          <LogoTile size={44} />
          <h2 className="mt-5 text-lg font-semibold">Aucun profil pour l'instant</h2>
          <p className="mt-1.5 text-[13px] text-t2">Créez votre premier profil : ça prend moins de 20 secondes.</p>
          <Button variant="brand" icon={Plus} className="mt-5" onClick={onNew}>
            Créer un profil
          </Button>
        </div>
      ) : list.length === 0 ? (
        <p className="text-t3 text-sm mt-16 text-center">Aucun profil ne correspond{needle ? ` à « ${q.trim()} »` : ' à ce groupe'}.</p>
      ) : (
        <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(232px,1fr))]">
          <AnimatePresence initial={false}>
            {list.map((p) => (
              <ProfileCard
                key={p.id}
                p={p}
                proxy={p.proxyId ? proxies.get(p.proxyId) : undefined}
                running={state.running.includes(p.id)}
                onScore={onScore}
                onLaunch={onLaunch}
                onEdit={onEdit}
                onSheet={onSheet}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </>
  )
}

const pill = 'h-[18px] px-2 rounded-full bg-white/22 backdrop-blur-sm text-[10px] font-semibold text-white inline-flex items-center gap-1.5 tnum whitespace-nowrap'
const dot = 'size-1.5 rounded-full shrink-0'

function StatusPill({ p, running }: { p: Profile; running: boolean }) {
  if (running)
    return (
      <span className={pill}>
        <span className={cx(dot, 'bg-ok')} />
        Lancé
      </span>
    )
  switch (p.status) {
    case 'generating':
      return (
        <span className={pill}>
          <Cookie size={10} strokeWidth={2.25} />
          Cookies {p.cookies.count}/{p.cookies.target}
        </span>
      )
    case 'warming':
      return (
        <span className={pill}>
          <span className={cx(dot, 'bg-warn pulse-dot')} />
          Réchauffement…
        </span>
      )
    case 'error':
      return (
        <span className={pill} title={p.statusDetail}>
          <span className={cx(dot, 'bg-danger')} />
          Erreur
        </span>
      )
    default:
      return (
        <span className={pill}>
          <span className={cx(dot, 'bg-white')} />
          Prêt
        </span>
      )
  }
}

function ProfileCard({ p, proxy, running, onScore, onLaunch, onEdit, onSheet }: {
  p: Profile
  proxy?: PublicProxy
  running: boolean
  onScore: (id: string) => void
  onLaunch: (id: string, rect: DOMRect) => void
  onEdit: (id: string) => void
  onSheet: (id: string) => void
}) {
  const accelerated = p.status === 'generating' && p.warmup.mode === 'accelerated'
  const fp = p.fingerprint
  const { dark } = chromeLook(fp.seed)
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, scale: 0.92, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.42, ease: EASE }}
      onDoubleClick={() => onEdit(p.id)}
      onContextMenu={(e) => {
        e.preventDefault()
        void api.showProfileMenu(p.id)
      }}
      className="relative flex flex-col min-h-[205px] rounded-2xl bg-card border border-white/7 card-shadow overflow-hidden"
    >
      <div className="h-16 shrink-0 px-3.5 flex items-center justify-between" style={{ background: gradient(p.color) }}>
        <div className="size-7 rounded-lg bg-white/22 grid place-items-center text-[11px] font-bold text-white">{p.initials}</div>
        <div className="flex items-center gap-2">
          <StatusPill p={p} running={running} />
          <ScoreRing value={p.score ?? 0} onClick={() => onScore(p.id)} title="Score de confiance" />
        </div>
      </div>
      <div className="flex-1 flex flex-col p-3.5 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[15px] font-[650] truncate">{p.name}</div>
          {accelerated && (
            <span className="shrink-0 text-[9px] font-bold tracking-[0.08em] text-warn border border-warn/50 bg-warn/8 rounded-[5px] px-1.5 py-0.5">ACCÉLÉRÉ</span>
          )}
        </div>
        <div className="text-xs text-t3 mt-0.5">
          {fp.osLabel} · Chrome {fp.browserMajor || '—'}
        </div>
        <div className="flex gap-1.5 mt-2.5">
          <Chip icon={Globe}>{p.country}</Chip>
          <Chip>
            {fp.window.width}×{fp.window.height}
          </Chip>
          <Chip icon={dark ? Moon : Sun}>{dark ? 'Sombre' : 'Clair'}</Chip>
        </div>
        <div className="mt-auto pt-3.5 flex items-center justify-between gap-2">
          <span className="text-[11px] text-t3 truncate">{p.network === 'tethering' ? `Téléphone${p.tetherTest?.city ? ` · ${p.tetherTest.city}` : ''}` : proxy ? proxyLabel(proxy) : 'Aucun proxy'}</span>
          <IconButton icon={IdCard} label="Fiche et documents" onClick={() => onSheet(p.id)} className="ml-auto shrink-0 size-[26px]" />
          <button
            type="button"
            title={running ? 'Déjà lancé — afficher la fenêtre' : undefined}
            data-launch={p.id}
            onClick={(e) => onLaunch(p.id, e.currentTarget.getBoundingClientRect())}
            className="shrink-0 h-[26px] rounded-lg bg-white text-[#0B0E14] px-2.5 text-xs font-semibold inline-flex items-center gap-1 hover:bg-white/90 transition-colors"
          >
            <Play size={10} strokeWidth={2.5} fill="currentColor" />
            Lancer
          </button>
        </div>
      </div>
    </motion.div>
  )
}
