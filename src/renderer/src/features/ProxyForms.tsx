import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Eye, EyeOff, Globe, Pencil, Plus, Upload } from 'lucide-react'
import type { AppState, ProxyDefaults, ProxyInput, ProxyMode, ProxyProtocol, ProxyType } from '../../../shared/types'
import { PROXY_PROTOCOLS, PROXY_TYPES } from '../../../shared/constants'
import { PROTOCOL_LABEL, PROXY_TYPE_LABEL } from '../../../shared/derive'
import { parseProxyLine, parseProxyList } from '../../../shared/proxyparse'
import { ProxyInputZ } from '../../../shared/schemas'
import { api, run, toast } from '../api'
import { Button, Field, Modal, ModalHeader, Segmented, cx, inputCls } from '../ui'
import { ProxyTestBlock } from './NewProfileModal'

const PROTOCOL_OPTS = PROXY_PROTOCOLS.map((v) => ({ value: v, label: PROTOCOL_LABEL[v] }))
const TYPE_OPTS = PROXY_TYPES.map((v) => ({ value: v, label: PROXY_TYPE_LABEL[v] }))
const MODE_OPTS: { value: ProxyMode; label: string }[] = [
  { value: 'static', label: 'Fixe' },
  { value: 'rotating', label: 'Rotatif' },
]
const DEFAULT_PORT: Record<ProxyProtocol, string> = { http: '8080', https: '443', socks5: '1080' }

interface FormProps {
  open: boolean
  editId: string | null
  state: AppState
  onClose: () => void
  onSaved?: (id: string) => void
}

export function ProxyFormModal({ open, editId, state, onClose, onSaved }: FormProps) {
  const editing = editId ? state.proxies.find((p) => p.id === editId) : undefined
  const [protocol, setProtocol] = useState<ProxyProtocol>('socks5')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [type, setType] = useState<ProxyType>('residential')
  const [mode, setMode] = useState<ProxyMode>('static')
  const [label, setLabel] = useState('')
  const [rotationUrl, setRotationUrl] = useState('')
  const [testKey, setTestKey] = useState(0)
  const [busy, setBusy] = useState(false)

  // Réinitialiser seulement à l'ouverture.
  useEffect(() => {
    if (!open) return
    setProtocol(editing?.protocol ?? 'socks5')
    setHost(editing?.host ?? '')
    setPort(editing ? String(editing.port) : '')
    setUsername(editing?.username ?? '')
    setPassword('')
    setShowPw(false)
    setType(editing?.type ?? 'residential')
    setMode(editing?.mode ?? 'static')
    setLabel(editing?.label ?? '')
    setRotationUrl(editing?.rotationUrl ?? '')
    setTestKey(0)
    setBusy(false)
  }, [open, editId])

  const input: ProxyInput = {
    protocol,
    host: host.trim(),
    port: Number(port || DEFAULT_PORT[protocol]),
    username: username.trim() || undefined,
    // Champ vide en modification = mot de passe inchangé.
    password: password || undefined,
    type,
    mode,
    label: label.trim() || undefined,
    rotationUrl: mode === 'rotating' ? rotationUrl.trim() : '',
  }
  const parsed = ProxyInputZ.safeParse(input)
  const error = host.trim() && !parsed.success ? parsed.error.issues[0]?.message : undefined

  function onPasteHost(text: string) {
    const r = parseProxyLine(text)
    if (!r.ok || !/[:@]/.test(text.trim())) return false
    if (r.value.protocol) setProtocol(r.value.protocol)
    setHost(r.value.host)
    setPort(String(r.value.port))
    if (r.value.username) setUsername(r.value.username)
    if (r.value.password) setPassword(r.value.password)
    return true
  }

  async function save() {
    if (!parsed.success || busy) return
    setBusy(true)
    const saved = await run(editing ? api.updateProxy(editing.id, parsed.data) : api.addProxy(parsed.data), editing ? 'Proxy enregistré' : 'Proxy ajouté')
    setBusy(false)
    if (!saved) return
    onSaved?.(saved.id)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} width={480} labelledBy="px-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <ModalHeader icon={editing ? Pencil : Plus} title={editing ? 'Modifier le proxy' : 'Ajouter un proxy'} id="px-title" />
        <div className="space-y-3">
          <Field label="Protocole">
            <Segmented value={protocol} onChange={setProtocol} options={PROTOCOL_OPTS} />
          </Field>
          <div className="grid grid-cols-[1fr_96px] gap-2.5">
            <Field label="Hôte" htmlFor="px-host" hint={error ? <span className="text-danger">{error}</span> : 'Collez une ligne complète : les champs se remplissent.'}>
              <input
                id="px-host"
                autoFocus
                className={inputCls}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                onPaste={(e) => {
                  if (onPasteHost(e.clipboardData.getData('text'))) e.preventDefault()
                }}
                placeholder="51.15.12.34 ou user:pass@hôte:port"
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <Field label="Port" htmlFor="px-port">
              <input
                id="px-port"
                className={cx(inputCls, 'tnum')}
                inputMode="numeric"
                value={port}
                onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))}
                placeholder={DEFAULT_PORT[protocol]}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Utilisateur" htmlFor="px-user">
              <input id="px-user" className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Mot de passe" htmlFor="px-pass">
              <div className="relative">
                <input
                  id="px-pass"
                  type={showPw ? 'text' : 'password'}
                  className={cx(inputCls, 'pr-9')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editing?.hasPassword ? '•••••••• (inchangé)' : undefined}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-t3 hover:text-t1"
                >
                  {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </Field>
          </div>
          <Field label="Type">
            <Segmented value={type} onChange={setType} options={TYPE_OPTS} />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Mode">
              <Segmented value={mode} onChange={setMode} options={MODE_OPTS} />
            </Field>
            <Field label="Ville / libellé" htmlFor="px-label" hint="Facultatif, rempli après le test">
              <input id="px-label" className={inputCls} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          </div>
          {mode === 'rotating' && (
            <Field label="URL de rotation" htmlFor="px-rot" hint="Appelée par « Changer d'IP »">
              <input id="px-rot" className={inputCls} value={rotationUrl} onChange={(e) => setRotationUrl(e.target.value)} placeholder="https://…" spellCheck={false} />
            </Field>
          )}
          <AnimatePresence initial={false}>
            {testKey > 0 && (
              <ProxyTestBlock
                key={testKey}
                eventId="draft"
                // En modification sans nouveau mot de passe, on teste le proxy enregistré.
                run={() => (editing && !password && editing.hasPassword ? api.testProxy(editing.id) : api.testProxyDraft(input))}
                onDone={(r) => {
                  if (r.ok && !label.trim() && r.city) setLabel(r.city)
                }}
              />
            )}
          </AnimatePresence>
        </div>
        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[110px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="outline" icon={Globe} disabled={!parsed.success} onClick={() => setTestKey((k) => k + 1)}>
            Tester
          </Button>
          <Button size="lg" variant="brand" type="submit" className="flex-1" disabled={!parsed.success} loading={busy}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function ImportProxiesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('')
  const [defaults, setDefaults] = useState<ProxyDefaults>({ protocol: 'socks5', type: 'residential', mode: 'static' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setText('')
      setBusy(false)
    }
  }, [open])

  const { items, errors } = useMemo(() => parseProxyList(text), [text])
  const preview = [
    `${items.length} ${items.length > 1 ? 'proxys détectés' : 'proxy détecté'}`,
    errors.length > 0 && `${errors.length} ${errors.length > 1 ? 'lignes invalides' : 'ligne invalide'} (ligne${errors.length > 1 ? 's' : ''} ${errors.map((e) => e.line).join(', ')})`,
  ]
    .filter(Boolean)
    .join(' · ')

  async function submit() {
    setBusy(true)
    const res = await run(api.importProxies(text, defaults))
    setBusy(false)
    if (!res) return
    toast('success', `${res.added} ${res.added > 1 ? 'proxys importés' : 'proxy importé'} · test en cours`)
    onClose()
    // Tests à la suite, en arrière-plan : les lignes se mettent à jour via l'état.
    void (async () => {
      for (const id of res.ids) await api.testProxy(id).catch(() => undefined)
    })()
  }

  return (
    <Modal open={open} onClose={onClose} width={520} labelledBy="ip-title">
      <ModalHeader icon={Upload} title="Importer des proxys" id="ip-title" />
      <Field label="Un proxy par ligne" htmlFor="ip-text">
        <textarea
          id="ip-text"
          autoFocus
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          placeholder={'hôte:port\nhôte:port:utilisateur:motdepasse\nutilisateur:motdepasse@hôte:port\nsocks5://utilisateur:motdepasse@hôte:port'}
          className={cx(inputCls, 'h-auto py-2.5 font-mono text-xs leading-5 resize-none')}
        />
      </Field>
      <p className={cx('mt-2 text-[11px] tnum', errors.length ? 'text-warn' : 'text-t3')}>{text.trim() ? preview : 'Formats acceptés : hôte:port, avec identifiants, ou URL http(s):// et socks5://'}</p>
      <div className="mt-3.5 space-y-2.5">
        <Field label="Protocole par défaut">
          <Segmented value={defaults.protocol} onChange={(protocol) => setDefaults((d) => ({ ...d, protocol }))} options={PROTOCOL_OPTS} />
        </Field>
        <Field label="Type">
          <Segmented value={defaults.type} onChange={(type) => setDefaults((d) => ({ ...d, type }))} options={TYPE_OPTS} />
        </Field>
        <Field label="Mode">
          <Segmented value={defaults.mode} onChange={(mode) => setDefaults((d) => ({ ...d, mode }))} options={MODE_OPTS} />
        </Field>
      </div>
      <div className="flex gap-2.5 mt-[18px]">
        <Button size="lg" className="w-[120px]" onClick={onClose}>
          Annuler
        </Button>
        <Button size="lg" variant="brand" icon={Upload} className="flex-1" disabled={items.length === 0} loading={busy} onClick={() => void submit()}>
          Importer et tester
        </Button>
      </div>
    </Modal>
  )
}
