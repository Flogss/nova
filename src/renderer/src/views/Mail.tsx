import { useState } from 'react'
import { Copy, ExternalLink, IdCard, Mail, Plus, Trash2 } from 'lucide-react'
import type { AppState, Profile } from '../../../shared/types'
import { webmailOf } from '../../../shared/derive'
import { plural } from '../../../shared/format'
import { api, run, toast } from '../api'
import { Button, Field, IconButton, PageHeader, cx, gradient, inputCls } from '../ui'

interface Row { key: string; email: string; profile?: Profile; note?: string; mailId?: string }

/**
 * Boîtes mail : celles des fiches de profil, et celles ajoutées ici (profil facultatif).
 * Avec un profil : Chrome du profil (proxy et empreinte). Sans profil : fenêtre de l'app, session à part, connexion de l'ordinateur.
 * Domaine à soi chez IONOS : une fenêtre commune à toutes ses adresses.
 */
export function MailView({ state, onOpenSheet }: { state: AppState; onOpenSheet: (id: string) => void }) {
  const [emails, setEmails] = useState('')
  // Le dernier domaine à soi utilisé est reproposé.
  const [domain, setDomain] = useState(() => state.mails.map((m) => m.email.split('@')[1]).findLast((d) => !webmailOf(d)) ?? '')
  const [profileId, setProfileId] = useState('')
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const byId = new Map(state.profiles.map((p) => [p.id, p]))
  const rows: Row[] = [
    ...state.profiles.flatMap((p) => (p.identity?.email ? [{ key: `p:${p.id}`, email: p.identity.email, profile: p }] : [])),
    ...state.mails.map((m) => ({ key: m.id, email: m.email, profile: m.profileId ? byId.get(m.profileId) : undefined, note: m.note, mailId: m.id })),
  ].sort((a, b) => a.email.localeCompare(b.email))

  async function add() {
    if (!emails.trim() || adding) return
    setAdding(true)
    const n = await run(api.addMails({ emails, domain: domain.trim() || undefined, profileId: profileId || undefined, note: note || undefined }))
    setAdding(false)
    if (n) {
      toast('success', plural(n, 'adresse ajoutée', 'adresses ajoutées'))
      setEmails('')
      setNote('')
    }
  }
  async function open(r: Row) {
    setBusy((b) => ({ ...b, [r.key]: true }))
    await run(api.openMail(r.mailId ?? r.profile!.id))
    setBusy((b) => ({ ...b, [r.key]: false }))
  }

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Mail" />
      <p className="text-[13px] text-t2 -mt-2 mb-4">
        Reliée à un profil, une boîte Outlook ou Gmail s'ouvre dans le Chrome de ce profil ; sans profil, dans une fenêtre de l'app avec la connexion de
        l'ordinateur. Les adresses d'un domaine IONOS s'ouvrent toutes dans une même fenêtre, sans proxy même avec un profil : connectez-y la boîte <code>*@votre-domaine</code> (attrape-tout),
        qui reçoit les mails de toutes les adresses.
      </p>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
        className="rounded-[14px] bg-card border border-white/7 card-shadow p-4 mb-4 flex gap-4"
      >
        <Field label="Noms ou adresses" htmlFor="ml-emails" className="flex-1 min-w-0">
          <textarea
            id="ml-emails"
            rows={5}
            maxLength={20_000}
            className={cx(inputCls, 'h-auto py-2 resize-none')}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder={'arthur.dupont, carotte22\nnom@outlook.fr'}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <div className="flex-1 min-w-0 grid grid-cols-2 gap-3 content-between">
          <Field label="Domaine des noms sans @" htmlFor="ml-domain">
            <input id="ml-domain" className={inputCls} maxLength={253} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="mondomaine.fr" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Profil (facultatif)" htmlFor="ml-profile">
            <select id="ml-profile" className={inputCls} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              <option value="">Aucun</option>
              {state.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note (facultative)" htmlFor="ml-note">
            <input id="ml-note" className={inputCls} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Usage, boutique…" />
          </Field>
          <Button type="submit" variant="brand" size="lg" icon={Plus} loading={adding} disabled={!emails.trim()} className="self-end">
            Ajouter
          </Button>
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center text-center py-16">
          <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
            <Mail size={20} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Aucune boîte mail</h2>
          <p className="mt-1.5 text-[13px] text-t2">Ajoutez une adresse ci-dessus, ou renseignez le mail dans la fiche d'un profil.</p>
        </div>
      ) : (
        <div className="rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden">
          {rows.map((r) => (
            <div key={r.key} className="h-14 px-4 flex items-center gap-3 border-b border-white/5 last:border-0">
              {r.profile ? (
                <span className="size-8 shrink-0 rounded-lg grid place-items-center text-[11px] font-bold text-white" style={{ background: gradient(r.profile.color) }}>
                  {r.profile.initials}
                </span>
              ) : (
                <span className="size-8 shrink-0 rounded-lg grid place-items-center bg-white/6 text-t2">
                  <Mail size={15} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold truncate">{r.email}</div>
                <div className="text-[11px] text-t3 truncate">
                  {r.profile ? r.profile.name : "Sans profil · connexion de l'ordinateur"}
                  {r.profile && state.running.includes(r.profile.id) && <span className="text-ok-text"> · lancé</span>}
                  {r.note && ` · ${r.note}`}
                </div>
              </div>
              <IconButton icon={Copy} label={`Copier ${r.email}`} onClick={() => void run(navigator.clipboard.writeText(r.email).then(() => true), 'Adresse copiée')} />
              {r.profile && <IconButton icon={IdCard} label="Fiche et documents" onClick={() => onOpenSheet(r.profile!.id)} />}
              {r.mailId && <IconButton icon={Trash2} label={`Retirer ${r.email} de la liste`} onClick={() => void run(api.deleteMail(r.mailId!), 'Mail retiré de la liste')} />}
              <Button size="sm" icon={ExternalLink} loading={!!busy[r.key]} onClick={() => void open(r)}>
                Ouvrir
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
