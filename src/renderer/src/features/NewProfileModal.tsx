import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Cookie, Dices, Globe, Loader2, Pencil, Plus, ShieldCheck, Target, TriangleAlert, X } from 'lucide-react'
import type { AppState, ProxyTestResult, PublicProxy, SiteResolution } from '../../../shared/types'
import { PROXY_TYPE_TILE, proxyLabel, proxyLocation, proxyMeta } from '../../../shared/derive'
import { countryName } from '../../../shared/countries'
import { clamp, fmtMs } from '../../../shared/format'
import { api, errMsg, run } from '../api'
import { useAppEvent } from '../store'
import { Button, EASE, Field, Flag, Modal, ModalHeader, Segmented, Toggle, cx, inputCls } from '../ui'

interface Props {
  open: boolean
  editId: string | null
  state: AppState
  defaultGroupId: string | null
  onClose: () => void
  /** Ouvre la modale d'ajout de proxy ; le callback reçoit l'id du proxy créé. */
  onAddProxy: (onSaved: (id: string) => void) => void
}

const normTarget = (v: string) => clamp(Math.round(Number(v) / 50) * 50 || 300, 50, 2000)

export function NewProfileModal({ open, editId, state, defaultGroupId, onClose, onAddProxy }: Props) {
  const editing = editId ? state.profiles.find((p) => p.id === editId) : undefined
  const [name, setName] = useState('')
  const [site, setSite] = useState('')
  const [res, setRes] = useState<SiteResolution | null>(null)
  const [proxyId, setProxyId] = useState<string | undefined>()
  const [network, setNetwork] = useState<'proxy' | 'tethering'>('proxy')
  const [tetherRun, setTetherRun] = useState(0)
  const [groupId, setGroupId] = useState<string | undefined>()
  const [cookiesOn, setCookiesOn] = useState(true)
  const [target, setTarget] = useState('300')
  const [busy, setBusy] = useState(false)

  // Réinitialiser seulement à l'ouverture (pas à chaque push d'état).
  useEffect(() => {
    if (!open) return
    setName(editing?.name ?? '')
    setSite(editing?.targetSite ?? '')
    setRes(null)
    setProxyId(editing?.proxyId)
    setNetwork(editing?.network ?? 'proxy')
    setGroupId(editing ? editing.groupId : defaultGroupId ?? undefined)
    setCookiesOn(true)
    setTarget(String(state.settings.cookieTargetDefault))
    setBusy(false)
  }, [open, editId])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      void api.resolveSite(site).then(setRes)
    }, 250)
    return () => clearTimeout(t)
  }, [site, open])

  const trimmed = name.trim()
  const valid = trimmed.length >= 1 && trimmed.length <= 40
  const nameTaken = valid && state.profiles.some((p) => p.id !== editId && p.name.trim().toLowerCase() === trimmed.toLowerCase())

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const tether = network === 'tethering'
    const ok = editing
      ? await run(api.updateProfile(editing.id, { name: trimmed, targetSite: site.trim() || null, network, proxyId: tether ? null : proxyId ?? null, groupId: groupId ?? null }))
      : await run(
          api.createProfile({
            name: trimmed,
            targetSite: site.trim() || undefined,
            network: tether ? 'tethering' : undefined,
            proxyId: tether ? undefined : proxyId,
            groupId,
            cookies: { target: normTarget(target), generateOnCreate: cookiesOn },
          }),
        )
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Modal open={open} onClose={onClose} width={480} labelledBy="np-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ModalHeader icon={editing ? Pencil : Plus} title={editing ? 'Modifier le profil' : 'Nouveau profil'} id="np-title" />
        <div className="space-y-3.5">
          <Field label="Nom du profil" htmlFor="np-name" hint={nameTaken ? <span className="text-warn">Un profil porte déjà ce nom</span> : undefined}>
            <input id="np-name" autoFocus className={inputCls} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="ex. Boutique FR 02" />
          </Field>

          <div>
            <Field label="Site cible" htmlFor="np-site">
              <div className="relative">
                <Target size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-t3 pointer-events-none" />
                <input
                  id="np-site"
                  className={cx(inputCls, 'pl-9')}
                  value={site}
                  onChange={(e) => setSite(e.target.value)}
                  placeholder="ex. amazon.fr, vinted.fr…"
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
            </Field>
            <AutoBox res={res} />
          </div>

          <div className="min-h-[170px]">
            <Field label="Connexion">
              <Segmented
                value={network}
                onChange={setNetwork}
                options={[
                  { value: 'proxy', label: 'Proxy' },
                  { value: 'tethering', label: 'Partage de connexion' },
                ]}
              />
            </Field>
            {network === 'proxy' ? (
              <div className="mt-2.5">
                <ProxySelect
                  proxies={state.proxies}
                  value={proxyId}
                  onChange={setProxyId}
                  required={res?.country}
                  editId={editId}
                  onAdd={() => onAddProxy((id) => setProxyId(id))}
                />
                <AnimatePresence initial={false}>{proxyId && <ProxyTestBlock key={proxyId} eventId={proxyId} run={() => api.testProxy(proxyId)} />}</AnimatePresence>
              </div>
            ) : (
              <div className="mt-2.5">
                <p className="text-[11.5px] text-t2 leading-relaxed">
                  Sans proxy : le profil sort par le partage de connexion de votre téléphone (Wi-Fi, USB ou Bluetooth). Il ne se lance que sur une IP mobile, et ses
                  connexions sont bloquées si le partage est coupé. Un seul profil à la fois ; mode avion du téléphone entre deux profils pour changer d'IP.
                </p>
                <ProxyTestBlock key={tetherRun} eventId="tether" kind="connection" run={() => api.testConnection()} />
                <Button size="sm" className="mt-2" onClick={() => setTetherRun((n) => n + 1)}>
                  Retester la connexion
                </Button>
              </div>
            )}
          </div>

          {editing ? (
            <Field label="Groupe" htmlFor="np-group">
              <div className="relative">
                <select id="np-group" className={cx(inputCls, 'pr-9 appearance-none')} value={groupId ?? ''} onChange={(e) => setGroupId(e.target.value || undefined)}>
                  <option value="">Aucun groupe</option>
                  {state.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-t3 pointer-events-none" />
              </div>
            </Field>
          ) : (
            <div className="flex items-center gap-3 rounded-xl bg-white/3 px-3 py-2.5 border border-transparent transition-[border-color,box-shadow] hover:border-warn/60 focus-within:border-warn/60 hover:shadow-[0_0_0_3px_rgba(245,165,36,0.12)] focus-within:shadow-[0_0_0_3px_rgba(245,165,36,0.12)]">
              <div className="size-7 rounded-lg grid place-items-center bg-warn/15 text-warn shrink-0">
                <Cookie size={15} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">Générer des cookies</div>
                <div className="text-[11px] text-t3">Visites réelles à la création</div>
              </div>
              <input
                type="number"
                min={50}
                max={2000}
                step={50}
                value={target}
                disabled={!cookiesOn}
                onChange={(e) => setTarget(e.target.value)}
                onBlur={() => setTarget(String(normTarget(target)))}
                aria-label="Nombre de cookies"
                className="ml-auto w-[52px] h-7 rounded-[7px] bg-input border border-white/7 text-center text-xs font-semibold tnum outline-none focus:border-warn/60 disabled:opacity-40"
              />
              <Toggle checked={cookiesOn} onChange={setCookiesOn} label="Générer des cookies" />
            </div>
          )}
          {!editing && (
            <p className="flex items-start gap-2 text-[11.5px] text-t2 leading-relaxed">
              <Dices size={14} className="shrink-0 mt-[2px] text-t3" />
              Fenêtre, thème, polices et position sont tirés au hasard pour ce profil, et cohérents entre eux.
            </p>
          )}
        </div>

        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[120px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="brand" type="submit" icon={editing ? Check : Plus} className="flex-1" disabled={!valid} loading={busy}>
            {editing ? 'Enregistrer' : 'Créer le profil'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function AutoBox({ res }: { res: SiteResolution | null }) {
  return (
    <AnimatePresence initial={false}>
      {res && (
        <motion.div
          key="auto"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: EASE }}
          className="overflow-hidden"
        >
          <div className="mt-2.5 rounded-[10px] border border-ok/30 bg-ok/12 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-ok-text">
              <ShieldCheck size={14} strokeWidth={2} />
              Réglé automatiquement pour {res.domain}
            </div>
            <ul className="mt-2 space-y-1.5">
              {res.requirements.map((r, i) => (
                <motion.li
                  key={`${res.domain}-${r}`}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.12 * (i + 1), duration: 0.2 }}
                  className="flex items-center gap-2 text-xs text-t1"
                >
                  <Check size={13} strokeWidth={2.5} className="text-ok shrink-0" />
                  {r}
                </motion.li>
              ))}
            </ul>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function ProxySelect({ proxies, value, onChange, required, editId, onAdd }: {
  proxies: PublicProxy[]
  value?: string
  onChange: (id: string) => void
  required?: string
  editId: string | null
  onAdd: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  // Proxys dédiés : un proxy déjà attribué n'est jamais proposé à un autre profil.
  const free = useMemo(
    () =>
      proxies
        .filter((p) => !p.assignedProfileId || p.assignedProfileId === editId)
        .sort((a, b) => {
          const ra = required && a.lastTest?.country === required ? 0 : 1
          const rb = required && b.lastTest?.country === required ? 0 : 1
          if (ra !== rb) return ra - rb
          const na = countryName(a.lastTest?.country) ?? '~'
          const nb = countryName(b.lastTest?.country) ?? '~'
          return na.localeCompare(nb, 'fr') || proxyLabel(a).localeCompare(proxyLabel(b), 'fr')
        }),
    [proxies, required, editId],
  )
  const selected = proxies.find((p) => p.id === value)

  return (
    <div ref={ref} className="relative">
      <button type="button" className={cx(inputCls, 'flex items-center gap-2 text-left')} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {selected ? (
          <>
            <Flag code={selected.lastTest?.country} />
            <span className="font-medium truncate">{proxyLabel(selected)}</span>
            <span className="ml-auto text-[11px] text-t3 shrink-0">{proxyMeta(selected)}</span>
          </>
        ) : (
          <span className="text-t3">Choisir un proxy…</span>
        )}
        <ChevronDown size={16} className={cx('text-t3 shrink-0 transition-transform', !selected && 'ml-auto', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            role="listbox"
            className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl bg-elev border border-white/10 shadow-[0_16px_40px_rgba(0,0,0,.5)] overflow-hidden"
          >
            <div className="max-h-[108px] overflow-y-auto">
              {free.length === 0 && <div className="h-9 px-3 flex items-center text-[13px] text-t3">Aucun proxy libre</div>}
              {free.map((p) => {
                const mismatch = required && p.lastTest?.country && p.lastTest.country !== required
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={p.id === value}
                    title={mismatch ? `Pays différent de celui exigé par le site (${required})` : undefined}
                    onClick={() => {
                      onChange(p.id)
                      setOpen(false)
                    }}
                    className={cx('w-full h-9 px-3 flex items-center gap-2.5 text-left hover:bg-white/5', p.id === value && 'bg-white/6')}
                  >
                    <Flag code={p.lastTest?.country} />
                    <span className="text-[13px] font-medium truncate">{proxyLabel(p)}</span>
                    <span className="ml-auto text-[11px] shrink-0 text-t3">{proxyMeta(p)}</span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onAdd()
              }}
              className="w-full h-9 px-3 flex items-center gap-2 text-[13px] text-t2 hover:text-t1 hover:bg-white/5 border-t border-white/6"
            >
              <Plus size={14} />
              Ajouter un proxy…
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

type TileKey = 'geo' | 'type' | 'latency' | 'blacklists' | 'fraud'
const TILES: { key: TileKey; label: string }[] = [
  { key: 'geo', label: 'Pays' },
  { key: 'type', label: 'Type' },
  { key: 'latency', label: 'Vitesse' },
  { key: 'blacklists', label: 'Listes noires' },
  { key: 'fraud', label: 'Fraude' },
]

function tilesFromResult(r: ProxyTestResult): Partial<Record<TileKey, string>> {
  if (!r.ok) return {}
  const verified = r.blacklists.filter((b) => b.listed !== null)
  return {
    geo: proxyLocation(r),
    type: r.detectedType ? PROXY_TYPE_TILE[r.detectedType] : undefined,
    latency: r.latencyMs != null ? fmtMs(r.latencyMs) : undefined,
    blacklists: verified.length ? `${verified.filter((b) => b.listed).length} / ${verified.length}` : undefined,
    fraud: r.fraudScore != null ? `${r.fraudScore} / 100` : undefined,
  }
}

/**
 * Test en direct : tuiles remplies par les événements `proxy-test-step` (id = eventId, « draft » pour un brouillon),
 * puis par le résultat final. Un nouveau test = un nouveau `key` (remontage).
 */
export function ProxyTestBlock({
  eventId,
  run: runTest,
  onDone,
  kind = 'proxy',
}: {
  eventId: string
  run: () => Promise<ProxyTestResult>
  onDone?: (r: ProxyTestResult) => void
  /** « connection » : connexion de l'ordinateur (partage de connexion), qui doit être une IP mobile. */
  kind?: 'proxy' | 'connection'
}) {
  const [tiles, setTiles] = useState<Partial<Record<TileKey, string>>>({})
  const [result, setResult] = useState<ProxyTestResult | null>(null)

  useAppEvent((e) => {
    if (e.type === 'proxy-test-step' && e.proxyId === eventId && e.status === 'ok' && e.step !== 'verdict' && e.value) {
      const step = e.step
      const value = e.value
      setTiles((t) => ({ ...t, [step]: value }))
    }
  })

  useEffect(() => {
    let alive = true
    runTest()
      .then((r) => {
        if (!alive) return
        setResult(r)
        setTiles((t) => ({ ...tilesFromResult(r), ...t }))
        onDone?.(r)
      })
      .catch((err) => {
        if (!alive) return
        const r: ProxyTestResult = { at: new Date().toISOString(), ok: false, health: 'dead', blacklists: [], reasons: [errMsg(err)] }
        setResult(r)
        onDone?.(r)
      })
    return () => {
      alive = false
    }
  }, [eventId])

  const verdict = result?.health
  const conn = kind === 'connection'
  const notMobile = conn && !!result?.ok && result.detectedType !== 'mobile'
  const tone = verdict === 'dead' || verdict === 'untested' || notMobile ? 'bad' : verdict === 'risky' ? 'warn' : 'ok'
  const verdictLabel = conn
    ? verdict === 'dead' || verdict === 'untested'
      ? 'Pas de connexion'
      : notMobile
        ? 'IP non mobile'
        : verdict === 'risky'
          ? 'IP mobile à risque'
          : 'IP mobile'
    : verdict === 'healthy'
      ? 'Proxy sain'
      : verdict === 'risky'
        ? 'Proxy à risque'
        : 'Proxy injoignable'
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }} className="overflow-hidden">
      <div className="mt-2.5 rounded-xl bg-white/3 px-3 py-2.5">
        <div className="flex items-center gap-2 h-5">
          <Globe size={14} className="text-t2" />
          <span className="text-xs font-semibold">{conn ? 'Test de la connexion' : 'Test du proxy'}</span>
          {!result && <Loader2 size={13} className="animate-spin text-t3" />}
          <AnimatePresence>
            {verdict && (
              <motion.span
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className={cx(
                  'ml-auto h-5 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1',
                  tone === 'ok' && 'border-ok/30 bg-ok/12 text-ok-text',
                  tone === 'warn' && 'border-warn/40 bg-warn/12 text-warn',
                  tone === 'bad' && 'border-danger/40 bg-danger/12 text-danger',
                )}
              >
                {tone === 'ok' ? <Check size={11} strokeWidth={3} /> : tone === 'warn' ? <TriangleAlert size={11} strokeWidth={2.5} /> : <X size={11} strokeWidth={3} />}
                {verdictLabel}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="grid grid-cols-5 gap-1.5 mt-2">
          {TILES.map(({ key, label }) => (
            <div key={key} className="rounded-lg bg-white/4 px-2 py-1.5 min-h-[44px]">
              {tiles[key] ? (
                <motion.div initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  <div className="flex items-center gap-1 text-[10px] text-t3">
                    <Check size={10} strokeWidth={3} className="text-ok" />
                    {label}
                  </div>
                  <div className="text-[11.5px] font-[650] mt-0.5 truncate tnum" title={tiles[key]}>
                    {tiles[key]}
                  </div>
                </motion.div>
              ) : (
                <div className="text-[10px] text-t3/50">{label}</div>
              )}
            </div>
          ))}
        </div>
        {result && result.reasons.length > 0 && (
          <ul className="mt-2 space-y-0.5">
            {result.reasons.map((r) => (
              <li key={r} className="text-[11px] text-t2">
                • {r}
              </li>
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  )
}
