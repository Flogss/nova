import { useEffect, useState } from 'react'
import { Check, Copy, Dices, FileText, FolderOpen, IdCard, Loader2, Paperclip, PictureInPicture2, Trash2 } from 'lucide-react'
import type { AppState, Identity, Profile, ProfileDocument } from '../../../shared/types'
import { ageOn } from '../../../shared/derive'
import { fmtDateTime } from '../../../shared/format'
import { chromeLook } from '../../../shared/profile'
import { api, run, toast } from '../api'
import { startStore, useAppState } from '../store'
import { Button, Field, IconButton, Modal, ModalHeader, Toasts, cx, gradient, inputCls } from '../ui'

const dec = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const fmtSize = (b: number) => (b < 1024 * 1024 ? `${dec.format(b / 1024)} Ko` : `${dec.format(b / 1024 / 1024)} Mo`)

// Longueurs maximales identiques à IdentityInputZ (schemas.ts).
const FIELDS: { key: keyof Identity; label: string; max: number; type?: string; wide?: boolean }[] = [
  { key: 'lastName', label: 'Nom', max: 60 },
  { key: 'firstName', label: 'Prénom', max: 60 },
  { key: 'birthDate', label: 'Date de naissance', max: 10, type: 'date' },
  { key: 'birthPlace', label: 'Lieu de naissance', max: 120 },
  { key: 'address', label: 'Adresse', max: 300, wide: true },
  { key: 'email', label: 'Mail', max: 254, type: 'email' },
  { key: 'phone', label: 'Téléphone', max: 30, type: 'tel' },
]

/** Copie en un clic ; la date part au format français (jj/mm/aaaa). */
function CopyButton({ field, value }: { field: (typeof FIELDS)[number]; value?: string }) {
  const [done, setDone] = useState(false)
  if (!value) return null
  const text = field.type === 'date' ? value.split('-').reverse().join('/') : value
  return (
    <button
      type="button"
      title={`Copier « ${field.label} »`}
      aria-label={`Copier « ${field.label} »`}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setDone(true)
            setTimeout(() => setDone(false), 1200)
          },
          () => toast('error', 'Copie impossible'),
        )
      }
      className="absolute right-1.5 top-1/2 -translate-y-1/2 size-7 grid place-items-center rounded-md text-t3 hover:text-t1 hover:bg-white/6 transition-colors"
    >
      {done ? <Check size={13} strokeWidth={2.5} className="text-ok" /> : <Copy size={13} />}
    </button>
  )
}

/** Réglages tirés au sort à la création du profil : ce que les sites voient de différent d'un profil à l'autre. */
function Device({ p, running, detached }: { p: Profile; running: boolean; detached?: boolean }) {
  const { fingerprint: fp, geolocation: geo } = p
  const look = chromeLook(fp.seed)
  const rows: [string, string][] = [
    ['Ordinateur', fp.osLabel],
    ['Navigateur', `Chrome ${fp.browserMajor || '—'}`],
    ['Fenêtre', `${fp.window.width} × ${fp.window.height}`],
    ['Thème', look.dark ? 'Sombre' : 'Clair'],
    ['Barre de favoris', look.bookmarksBar ? 'Affichée' : 'Masquée'],
    ['Texte minimum', look.minSize ? `${look.minSize} px` : 'Aucun'],
    ['Polices', `${look.serif}, ${look.sans}`],
    ['Police du code', `${look.mono} ${look.monoSize}`],
    ['Langue', p.locale],
    ['Fuseau', p.timezone],
    ['Position', geo ? `${geo.latitude.toFixed(3)} ; ${geo.longitude.toFixed(3)}` : '—'],
  ]
  return (
    <section className="mt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold">Appareil</h3>
        <Button
          size="sm"
          icon={Dices}
          disabled={running}
          title={running ? 'Fermez Chrome avant de changer ses réglages' : "Tirer d'autres réglages, appliqués au prochain lancement"}
          onClick={() => void run(api.regenerateFingerprint(p.id), 'Nouveaux réglages, appliqués au prochain lancement')}
        >
          Tirer au sort
        </Button>
      </div>
      <p className="mt-1 text-[11.5px] text-t3">L'ordinateur et Chrome sont les vrais ; le reste est propre à ce profil.</p>
      <dl className={cx('mt-2 rounded-xl bg-white/3 px-3 py-2 grid gap-x-6', !detached && 'grid-cols-2')}>
        {rows.map(([label, value]) => (
          <div key={label} className="h-7 flex items-center justify-between gap-3 min-w-0">
            <dt className="text-[11.5px] text-t3 shrink-0">{label}</dt>
            <dd className="text-xs text-t1 tnum truncate" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Fiche et documents d'un profil : dans la fenêtre modale, ou seule dans sa fenêtre (`detached`). */
function SheetEditor({ p, running, detached, onDone }: { p: Profile; running: boolean; detached?: boolean; onDone?: () => void }) {
  const saved = JSON.stringify(p.identity ?? {})
  const [form, setForm] = useState<Identity>(() => p.identity ?? {})
  const [dirty, setDirty] = useState(false)
  const [docs, setDocs] = useState<ProfileDocument[] | null>(null)
  const [busy, setBusy] = useState(false)
  const age = ageOn(form.birthDate)

  // Fiche enregistrée ailleurs (l'autre fenêtre) : on la suit tant que rien n'est modifié ici.
  useEffect(() => {
    if (!dirty) setForm(JSON.parse(saved) as Identity)
  }, [saved])

  // Documents relus quand la fenêtre reprend le focus (ajoutés depuis le Finder ou l'autre fenêtre).
  useEffect(() => {
    let alive = true
    const load = () => void run(api.listDocuments(p.id)).then((d) => alive && d && setDocs(d))
    load()
    window.addEventListener('focus', load)
    return () => {
      alive = false
      window.removeEventListener('focus', load)
    }
  }, [p.id])

  async function save() {
    if (busy) return false
    setBusy(true)
    const r = await run(api.updateProfile(p.id, { identity: form }), 'Fiche enregistrée')
    setBusy(false)
    if (r) setDirty(false)
    return !!r
  }
  async function detach() {
    // Rien de perdu : les modifications en cours sont enregistrées avant de passer à la fenêtre.
    if (dirty && !(await save())) return
    await run(api.openSheetWindow(p.id))
    onDone?.()
  }
  async function addDocs() {
    const d = await run(api.addDocuments(p.id))
    if (d) setDocs(d)
  }
  async function trash(name: string) {
    const d = await run(api.trashDocument(p.id, name), 'Document mis à la corbeille')
    if (d) setDocs(d)
  }

  return (
    <form
      className={detached ? 'flex-1 min-h-0 flex flex-col' : undefined}
      onSubmit={(e) => {
        e.preventDefault()
        void save().then((ok) => ok && !detached && onDone?.())
      }}
    >
      {detached ? (
        <div className="px-4 py-3 flex items-center gap-2.5 border-b border-white/6">
          <div className="size-8 rounded-[9px] grid place-items-center text-[11px] font-bold text-white shrink-0" style={{ background: gradient(p.color) }}>
            {p.initials}
          </div>
          <div className="min-w-0">
            <h1 className="text-[13px] font-semibold truncate">{p.name}</h1>
            <p className="text-[11px] text-t3">{age != null ? `${age} ans · ` : ''}enregistrée sur cet ordinateur</p>
          </div>
        </div>
      ) : (
        <>
          <ModalHeader icon={IdCard} title="Fiche et documents" id="sheet-title" />
          <div className="-mt-1 mb-3.5 flex items-center justify-between gap-3">
            <p className="text-xs text-t2 min-w-0 truncate">{p.name} · enregistré uniquement sur cet ordinateur.</p>
            <Button size="sm" icon={PictureInPicture2} onClick={() => void detach()} title="Garder la fiche ouverte dans sa propre fenêtre, au premier plan">
              Fenêtre à part
            </Button>
          </div>
        </>
      )}

      <div className={detached ? 'flex-1 overflow-y-auto px-4 py-3' : undefined}>
        <div className={cx('grid gap-3', !detached && 'grid-cols-2')}>
          {FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              htmlFor={`sheet-${f.key}`}
              className={f.wide && !detached ? 'col-span-2' : undefined}
              hint={f.key === 'birthDate' && age != null ? <span className="text-t1 font-semibold">{age} ans</span> : undefined}
            >
              <div className="relative">
                <input
                  id={`sheet-${f.key}`}
                  type={f.type ?? 'text'}
                  className={cx(inputCls, 'pr-9')}
                  maxLength={f.max}
                  value={form[f.key] ?? ''}
                  max={f.type === 'date' ? new Date().toISOString().slice(0, 10) : undefined}
                  onChange={(e) => {
                    setForm((x) => ({ ...x, [f.key]: e.target.value }))
                    setDirty(true)
                  }}
                  autoComplete="off"
                />
                <CopyButton field={f} value={form[f.key]} />
              </div>
            </Field>
          ))}
        </div>

        <Device p={p} running={running} detached={detached} />

        <div className="mt-5 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Documents</h3>
          {detached ? (
            <div className="flex">
              <IconButton icon={FolderOpen} label="Ouvrir le dossier" onClick={() => void run(api.openDocumentsFolder(p.id))} />
              <IconButton icon={Paperclip} label="Ajouter des documents" onClick={() => void addDocs()} />
            </div>
          ) : (
            <div className="flex gap-1.5">
              <Button size="sm" icon={FolderOpen} onClick={() => void run(api.openDocumentsFolder(p.id))}>
                Ouvrir le dossier
              </Button>
              <Button size="sm" icon={Paperclip} onClick={() => void addDocs()}>
                Ajouter des documents
              </Button>
            </div>
          )}
        </div>
        <div className={cx('mt-2 rounded-xl bg-white/3 overflow-y-auto', !detached && 'max-h-[200px]')}>
          {docs === null ? (
            <p className="text-xs text-t3 px-3 py-4 text-center">Chargement…</p>
          ) : docs.length === 0 ? (
            <p className="text-xs text-t3 px-3 py-4 text-center">Aucun document. PDF, images ou autres fichiers : ils sont copiés dans le dossier du profil.</p>
          ) : (
            docs.map((d) => (
              <div key={d.name} className="h-10 px-3 flex items-center gap-2.5 border-b border-white/5 last:border-0">
                <FileText size={14} className="text-t3 shrink-0" />
                <button
                  type="button"
                  title={`Ouvrir ${d.name}`}
                  onClick={() => void run(api.openDocument(p.id, d.name))}
                  className="min-w-0 flex-1 text-left text-[13px] truncate hover:underline"
                >
                  {d.name}
                </button>
                <span className="text-[11px] text-t3 tnum shrink-0">
                  {fmtSize(d.size)}
                  {!detached && ` · ${fmtDateTime(d.addedAt)}`}
                </span>
                <IconButton icon={Trash2} label={`Mettre « ${d.name} » à la corbeille`} onClick={() => void trash(d.name)} className="size-7 shrink-0" />
              </div>
            ))
          )}
        </div>
      </div>

      {detached ? (
        <div className="px-4 py-3 border-t border-white/6 flex items-center justify-between gap-2">
          <span className={cx('text-[11px]', dirty ? 'text-warn' : 'text-t3')}>{dirty ? 'Modifications non enregistrées' : 'À jour'}</span>
          <Button type="submit" variant="brand" size="sm" loading={busy} disabled={!dirty}>
            Enregistrer
          </Button>
        </div>
      ) : (
        <div className="flex justify-end gap-2 mt-5">
          <Button onClick={onDone}>Fermer</Button>
          <Button type="submit" variant="brand" loading={busy}>
            Enregistrer la fiche
          </Button>
        </div>
      )}
    </form>
  )
}

/** Fiche du profil (enregistrée avec le profil) et documents copiés dans son dossier. */
export function ProfileSheet({ id, state, onClose }: { id: string | null; state: AppState; onClose: () => void }) {
  const p = id ? state.profiles.find((x) => x.id === id) : undefined
  return (
    <Modal open={!!p} onClose={onClose} width={620} labelledBy="sheet-title">
      {p && <SheetEditor key={p.id} p={p} running={state.running.includes(p.id)} onDone={onClose} />}
    </Modal>
  )
}

/** Fenêtre à part (?view=sheet&profile=…) : la fiche reste ouverte à côté du navigateur du profil. */
export function SheetWindow({ profileId }: { profileId: string }) {
  useEffect(() => startStore(false), [])
  const state = useAppState()
  const p = state?.profiles.find((x) => x.id === profileId)
  useEffect(() => {
    if (p) document.title = `Fiche · ${p.name}`
  }, [p?.name])
  return (
    <div className="h-screen flex flex-col bg-app-gradient text-t1 overflow-hidden">
      {!state ? (
        <Loader2 size={18} className="m-auto animate-spin text-t3" />
      ) : p ? (
        <SheetEditor key={p.id} p={p} running={state.running.includes(p.id)} detached />
      ) : (
        <p className="m-auto text-sm text-t2">Ce profil a été supprimé.</p>
      )}
      <Toasts />
    </div>
  )
}
