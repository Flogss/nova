import { Fragment, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Globe, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import type { AppState, ProxyHealth, PublicProxy } from '../../../shared/types'
import { MODE_LABEL, PROTOCOL_LABEL, proxyLabel, proxyLocation } from '../../../shared/derive'
import { fmtDateTime, fmtMs } from '../../../shared/format'
import { FRAUD_RISKY } from '../../../shared/constants'
import { api, run, toast } from '../api'
import { Button, EASE, Flag, IconButton, PageHeader, SearchInput, cx, gradient, type ConfirmOpts } from '../ui'
import { ProxyTestBlock } from '../features/NewProfileModal'

interface Props {
  state: AppState
  onAdd: () => void
  onEdit: (id: string) => void
  onImport: () => void
  onConfirm: (o: ConfirmOpts) => void
}

const HEALTH: Record<ProxyHealth, { label: string; cls: string }> = {
  healthy: { label: 'Sain', cls: 'bg-ok/12 text-ok-text border-ok/30' },
  risky: { label: 'À risque', cls: 'bg-warn/12 text-warn border-warn/40' },
  dead: { label: 'Injoignable', cls: 'bg-danger/12 text-danger border-danger/40' },
  untested: { label: 'Non testé', cls: 'bg-white/5 text-t3 border-white/10' },
}
const COLS = 'grid grid-cols-[minmax(0,2.2fr)_96px_70px_84px_56px_118px_minmax(0,1.2fr)_96px] items-center gap-3'

export function ProxiesView({ state, onAdd, onEdit, onImport, onConfirm }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [runs, setRuns] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [bulk, setBulk] = useState(false)
  const profiles = useMemo(() => new Map(state.profiles.map((p) => [p.id, p])), [state.profiles])
  const needle = q.trim().toLowerCase()
  const list = state.proxies.filter(
    (p) => !needle || [proxyLabel(p), p.host, p.lastTest?.country ?? '', p.lastTest?.exitIp ?? '', p.label ?? ''].some((s) => s.toLowerCase().includes(needle)),
  )

  const setBusyFor = (id: string, v: boolean) => setBusy((b) => ({ ...b, [id]: v }))
  // Un test lancé depuis la ligne ouvre le détail et y affiche les tuiles en direct.
  const testOne = (id: string) => {
    setOpen(id)
    setBusyFor(id, true)
    setRuns((r) => ({ ...r, [id]: (r[id] ?? 0) + 1 }))
  }

  async function testAll() {
    setBulk(true)
    for (const p of list) {
      setBusyFor(p.id, true)
      await api.testProxy(p.id).catch(() => undefined)
      setBusyFor(p.id, false)
    }
    setBulk(false)
  }

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Proxys">
        <SearchInput value={q} onChange={setQ} placeholder="Rechercher un proxy" icon={Search} />
        <Button icon={Upload} onClick={onImport}>
          Importer
        </Button>
        <Button icon={RefreshCw} onClick={() => void testAll()} loading={bulk} disabled={state.proxies.length === 0}>
          Tout tester
        </Button>
        <Button variant="brand" icon={Plus} onClick={onAdd}>
          Ajouter un proxy
        </Button>
      </PageHeader>

      {state.proxies.length === 0 ? (
        <div className="flex flex-col items-center text-center py-24">
          <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
            <Globe size={20} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Aucun proxy pour l'instant</h2>
          <p className="mt-1.5 text-[13px] text-t2">Chaque profil a besoin d'un proxy dédié. Ajoutez-les un par un ou importez une liste.</p>
          <div className="flex gap-2 mt-5">
            <Button icon={Upload} onClick={onImport}>
              Importer une liste
            </Button>
            <Button variant="brand" icon={Plus} onClick={onAdd}>
              Ajouter un proxy
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden">
          <div className={cx(COLS, 'h-9 px-4 text-[11px] text-t3 border-b border-white/6')}>
            <span>Proxy</span>
            <span>Statut</span>
            <span>Vitesse</span>
            <span>Listes noires</span>
            <span title="Score de fraude IPQualityScore (0–100)">Fraude</span>
            <span>IP de sortie</span>
            <span>Profil</span>
            <span />
          </div>
          {list.length === 0 && <p className="text-sm text-t3 text-center py-10">Aucun proxy ne correspond à « {q.trim()} ».</p>}
          {list.map((p) => {
            const owner = p.assignedProfileId ? profiles.get(p.assignedProfileId) : undefined
            const t = p.lastTest
            const verified = t?.blacklists.filter((b) => b.listed !== null) ?? []
            const health = HEALTH[t?.health ?? 'untested']
            const isTesting = !!busy[p.id]
            return (
              <Fragment key={p.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpen((o) => (o === p.id ? null : p.id))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setOpen((o) => (o === p.id ? null : p.id))
                  }}
                  className={cx(COLS, 'h-[52px] px-4 border-b border-white/5 last:border-0 hover:bg-white/3 cursor-pointer', open === p.id && 'bg-white/3')}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <Flag code={t?.country} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{proxyLabel(p)}</div>
                      <div className="text-[11px] text-t3 truncate tnum">
                        {t?.country ?? '—'} · {MODE_LABEL[p.mode]} · {PROTOCOL_LABEL[p.protocol]} · {p.host}:{p.port}
                      </div>
                    </div>
                  </div>
                  <span>
                    {isTesting ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-t2">
                        <Loader2 size={12} className="animate-spin" />
                        Test…
                      </span>
                    ) : (
                      <span className={cx('inline-flex h-5 items-center px-2 rounded-md border text-[11px] font-semibold', health.cls)}>{health.label}</span>
                    )}
                  </span>
                  <span className="text-xs tnum">{fmtMs(t?.latencyMs)}</span>
                  <span className="text-xs tnum">{verified.length ? `${verified.filter((b) => b.listed).length} / ${verified.length}` : '—'}</span>
                  <span className={cx('text-xs tnum', (t?.fraudScore ?? 0) >= FRAUD_RISKY && 'text-danger font-semibold')}>{t?.fraudScore ?? '—'}</span>
                  <span className="text-xs tnum truncate">{t?.exitIp ?? '—'}</span>
                  <span className="min-w-0">
                    {owner ? (
                      <span className="inline-flex items-center gap-1.5 max-w-full">
                        <span className="size-[18px] rounded-[5px] grid place-items-center text-[8px] font-bold text-white shrink-0" style={{ background: gradient(owner.color) }}>
                          {owner.initials}
                        </span>
                        <span className="text-xs truncate">{owner.name}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-t3">Libre</span>
                    )}
                  </span>
                  <span className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <IconButton icon={RefreshCw} label="Tester" onClick={() => testOne(p.id)} disabled={isTesting} />
                    <IconButton icon={Pencil} label="Modifier" onClick={() => onEdit(p.id)} />
                    <IconButton
                      icon={Trash2}
                      label="Supprimer"
                      onClick={() =>
                        onConfirm({
                          title: 'Supprimer ce proxy ?',
                          message: owner ? `Le profil « ${owner.name} » n'aura plus de proxy.` : 'Cette action est définitive.',
                          confirmLabel: 'Supprimer',
                          danger: true,
                          onConfirm: () => run(api.deleteProxy(p.id), 'Proxy supprimé'),
                        })
                      }
                    />
                  </span>
                </div>
                <AnimatePresence initial={false}>
                  {open === p.id && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: EASE }}
                      className="overflow-hidden border-b border-white/5 bg-white/[0.02]"
                    >
                      <ProxyDetail p={p} testKey={runs[p.id] ?? 0} onTested={() => setBusyFor(p.id, false)} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </Fragment>
            )
          })}
        </div>
      )}
    </>
  )
}

function ProxyDetail({ p, testKey, onTested }: { p: PublicProxy; testKey: number; onTested: () => void }) {
  const t = p.lastTest
  const [rotating, setRotating] = useState(false)
  const rows: [string, string | undefined][] = [
    ['Localisation', t?.ok ? proxyLocation(t) : undefined],
    ['ASN', t?.asn],
    ['FAI', t?.isp],
    ['Score de fraude', t?.fraudScore != null ? `${t.fraudScore} / 100` : undefined],
    ['Fuseau', t?.timezone],
    ['Dernier test', t ? fmtDateTime(t.at) : undefined],
  ]
  return (
    <div className="px-4 py-3.5 grid grid-cols-[1.3fr_1fr] gap-6">
      <div>
        <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-xs">
          {rows.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="text-t3">{k}</dt>
              <dd className="truncate">{v || '—'}</dd>
            </Fragment>
          ))}
        </dl>
        {testKey > 0 ? (
          <ProxyTestBlock key={testKey} eventId={p.id} run={() => api.testProxy(p.id)} onDone={onTested} />
        ) : (
          t &&
          t.reasons.length > 0 && (
            <ul className="mt-2.5 space-y-0.5">
              {t.reasons.map((r) => (
                <li key={r} className="text-[11px] text-warn">
                  • {r}
                </li>
              ))}
            </ul>
          )
        )}
      </div>
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-t3">10 dernières IP</span>
          {p.rotationUrl && (
            <Button
              size="sm"
              icon={RefreshCw}
              loading={rotating}
              onClick={async () => {
                setRotating(true)
                const r = await run(api.rotateProxyIp(p.id))
                setRotating(false)
                if (r?.exitIp) toast('success', `Nouvelle IP : ${r.exitIp}`)
              }}
            >
              Changer d'IP
            </Button>
          )}
        </div>
        <ul className="mt-1.5 space-y-1">
          {p.ipHistory.length === 0 && <li className="text-xs text-t3">Aucune mesure</li>}
          {[...p.ipHistory]
            .reverse()
            .slice(0, 10)
            .map((h, i) => (
              <li key={`${h.at}-${i}`} className="flex justify-between text-xs tnum">
                <span>{h.ip}</span>
                <span className="text-t3">{fmtDateTime(h.at)}</span>
              </li>
            ))}
        </ul>
      </div>
    </div>
  )
}
