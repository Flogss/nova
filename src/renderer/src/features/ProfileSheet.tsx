import { useEffect, useState } from 'react'
import { FileText, FolderOpen, IdCard, Paperclip, Trash2 } from 'lucide-react'
import type { AppState, Identity, ProfileDocument } from '../../../shared/types'
import { ageOn } from '../../../shared/derive'
import { fmtDateTime } from '../../../shared/format'
import { api, run } from '../api'
import { Button, Field, IconButton, Modal, ModalHeader, inputCls } from '../ui'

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

/** Fiche du profil (enregistrée avec le profil) et documents copiés dans son dossier. */
export function ProfileSheet({ id, state, onClose }: { id: string | null; state: AppState; onClose: () => void }) {
  const p = id ? state.profiles.find((x) => x.id === id) : undefined
  const [form, setForm] = useState<Identity>({})
  const [docs, setDocs] = useState<ProfileDocument[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setForm(p?.identity ?? {})
    setDocs(null)
    setBusy(false)
    if (id) void run(api.listDocuments(id)).then((d) => alive && d && setDocs(d))
    return () => {
      alive = false
    }
  }, [id])

  const age = ageOn(form.birthDate)

  async function save() {
    if (!p || busy) return
    setBusy(true)
    const r = await run(api.updateProfile(p.id, { identity: form }), 'Fiche enregistrée')
    setBusy(false)
    if (r) onClose()
  }
  async function addDocs() {
    if (!p) return
    const d = await run(api.addDocuments(p.id))
    if (d) setDocs(d)
  }
  async function trash(name: string) {
    if (!p) return
    const d = await run(api.trashDocument(p.id, name), 'Document mis à la corbeille')
    if (d) setDocs(d)
  }

  return (
    <Modal open={!!p} onClose={onClose} width={620} labelledBy="sheet-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <ModalHeader icon={IdCard} title="Fiche et documents" id="sheet-title" />
        <p className="text-xs text-t2 -mt-1 mb-3.5">{p?.name} · enregistré uniquement sur cet ordinateur.</p>

        <div className="grid grid-cols-2 gap-3">
          {FIELDS.map((f) => (
            <Field
              key={f.key}
              label={f.label}
              htmlFor={`sheet-${f.key}`}
              className={f.wide ? 'col-span-2' : undefined}
              hint={f.key === 'birthDate' && age != null ? <span className="text-t1 font-semibold">{age} ans</span> : undefined}
            >
              <input
                id={`sheet-${f.key}`}
                type={f.type ?? 'text'}
                className={inputCls}
                maxLength={f.max}
                value={form[f.key] ?? ''}
                max={f.type === 'date' ? new Date().toISOString().slice(0, 10) : undefined}
                onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))}
                autoComplete="off"
              />
            </Field>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Documents</h3>
          <div className="flex gap-1.5">
            <Button size="sm" icon={FolderOpen} onClick={() => p && void run(api.openDocumentsFolder(p.id))}>
              Ouvrir le dossier
            </Button>
            <Button size="sm" icon={Paperclip} onClick={() => void addDocs()}>
              Ajouter des documents
            </Button>
          </div>
        </div>
        <div className="mt-2 rounded-xl bg-white/3 max-h-[200px] overflow-y-auto">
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
                  onClick={() => p && void run(api.openDocument(p.id, d.name))}
                  className="min-w-0 flex-1 text-left text-[13px] truncate hover:underline"
                >
                  {d.name}
                </button>
                <span className="text-[11px] text-t3 tnum shrink-0">
                  {fmtSize(d.size)} · {fmtDateTime(d.addedAt)}
                </span>
                <IconButton icon={Trash2} label={`Mettre « ${d.name} » à la corbeille`} onClick={() => void trash(d.name)} className="size-7 shrink-0" />
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <Button onClick={onClose}>Fermer</Button>
          <Button type="submit" variant="brand" loading={busy}>
            Enregistrer la fiche
          </Button>
        </div>
      </form>
    </Modal>
  )
}
