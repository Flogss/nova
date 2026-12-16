import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import type { AppState, Group } from '../../../shared/types'
import { plural } from '../../../shared/format'
import { api, run } from '../api'
import { Button, EASE, Field, GRADIENTS, IconButton, Modal, ModalHeader, PageHeader, gradient, inputCls, type ConfirmOpts } from '../ui'

interface Props { state: AppState; onOpen: (groupId: string) => void; onConfirm: (o: ConfirmOpts) => void }

export function GroupsView({ state, onOpen, onConfirm }: Props) {
  const [modal, setModal] = useState<{ group?: Group } | null>(null)
  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Groupes">
        <Button variant="brand" icon={Plus} onClick={() => setModal({})}>
          Nouveau groupe
        </Button>
      </PageHeader>

      {state.groups.length === 0 ? (
        <div className="flex flex-col items-center text-center py-24">
          <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
            <FolderPlus size={20} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Aucun groupe</h2>
          <p className="mt-1.5 text-[13px] text-t2">Rangez vos profils par usage : e-commerce, publicité…</p>
          <Button variant="brand" icon={Plus} className="mt-5" onClick={() => setModal({})}>
            Créer un groupe
          </Button>
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
          {state.groups.map((g, i) => {
            const members = state.profiles.filter((p) => p.groupId === g.id)
            return (
              <motion.div
                key={g.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, duration: 0.3, ease: EASE }}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(g.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpen(g.id)
                }}
                className="group relative h-24 rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden cursor-pointer hover:border-white/12 transition-colors"
              >
                <span className="absolute left-0 inset-y-0 w-1" style={{ background: GRADIENTS[g.color][0] }} />
                <div className="h-full pl-5 pr-3.5 py-3.5 flex flex-col justify-between">
                  <div>
                    <div className="text-[15px] font-[650] truncate pr-16">{g.name}</div>
                    <div className="text-[11px] text-t3 mt-0.5">{plural(members.length, 'profil', 'profils')}</div>
                  </div>
                  <div className="flex">
                    {members.slice(0, 5).map((m) => (
                      <span
                        key={m.id}
                        title={m.name}
                        className="size-[22px] -ml-1.5 first:ml-0 rounded-full grid place-items-center text-[8px] font-bold text-white ring-2 ring-card"
                        style={{ background: gradient(m.color) }}
                      >
                        {m.initials}
                      </span>
                    ))}
                    {members.length > 5 && <span className="ml-1.5 text-[11px] text-t3 self-center">+{members.length - 5}</span>}
                  </div>
                </div>
                <div className="absolute top-2.5 right-2.5 flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                  <IconButton icon={Pencil} label="Renommer" onClick={() => setModal({ group: g })} />
                  <IconButton
                    icon={Trash2}
                    label="Supprimer"
                    onClick={() =>
                      onConfirm({
                        title: `Supprimer le groupe « ${g.name} » ?`,
                        message: 'Ses profils deviennent sans groupe. Ils ne sont pas supprimés.',
                        confirmLabel: 'Supprimer',
                        danger: true,
                        onConfirm: () => run(api.deleteGroup(g.id), 'Groupe supprimé'),
                      })
                    }
                  />
                </div>
              </motion.div>
            )
          })}
        </div>
      )}
      <GroupNameModal open={modal !== null} group={modal?.group} onClose={() => setModal(null)} />
    </>
  )
}

function GroupNameModal({ open, group, onClose }: { open: boolean; group?: Group; onClose: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setName(group?.name ?? '')
      setBusy(false)
    }
  }, [open, group])
  const valid = name.trim().length >= 1 && name.trim().length <= 40

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const ok = await run(group ? api.updateGroup(group.id, { name: name.trim() }) : api.createGroup(name.trim()))
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Modal open={open} onClose={onClose} width={380} labelledBy="grp-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ModalHeader icon={group ? Pencil : FolderPlus} title={group ? 'Renommer le groupe' : 'Nouveau groupe'} id="grp-title" />
        <Field label="Nom du groupe" htmlFor="grp-name">
          <input id="grp-name" autoFocus className={inputCls} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="ex. E-commerce" />
        </Field>
        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[110px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="brand" type="submit" className="flex-1" disabled={!valid} loading={busy}>
            {group ? 'Enregistrer' : 'Créer le groupe'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
