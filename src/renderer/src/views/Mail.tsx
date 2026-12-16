import { useState } from 'react'
import { ExternalLink, IdCard, Mail } from 'lucide-react'
import type { AppState } from '../../../shared/types'
import { api, run } from '../api'
import { Button, IconButton, PageHeader, cx, gradient, inputCls } from '../ui'

const OUTLOOK_URL = 'https://outlook.live.com/mail/0/'

/** Boîtes Outlook reliées aux profils : chacune s'ouvre dans le Chrome de son profil (proxy et empreinte du profil). */
export function MailView({ state, onOpenSheet }: { state: AppState; onOpenSheet: (id: string) => void }) {
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const linked = state.profiles.filter((p) => p.identity?.email)
  const unlinked = state.profiles.filter((p) => !p.identity?.email)

  async function open(id: string) {
    setBusy((b) => ({ ...b, [id]: true }))
    await run(api.openInProfile(id, OUTLOOK_URL))
    setBusy((b) => ({ ...b, [id]: false }))
  }

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Mail">
        {unlinked.length > 0 && (
          <select
            aria-label="Relier une boîte mail à un profil"
            className={cx(inputCls, 'h-[34px] w-auto pr-8 text-xs')}
            value=""
            onChange={(e) => e.target.value && onOpenSheet(e.target.value)}
          >
            <option value="">Relier un profil…</option>
            {unlinked.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </PageHeader>
      <p className="text-[13px] text-t2 -mt-2 mb-4">
        Chaque boîte Outlook s'ouvre dans le Chrome de son profil, avec son proxy et son empreinte. Connectez-vous une fois : la session reste dans le profil.
      </p>

      {linked.length === 0 ? (
        <div className="flex flex-col items-center text-center py-20">
          <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
            <Mail size={20} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Aucune boîte mail reliée</h2>
          <p className="mt-1.5 text-[13px] text-t2">Renseignez l'adresse mail dans la fiche d'un profil pour la retrouver ici.</p>
        </div>
      ) : (
        <div className="rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden">
          {linked.map((p) => (
            <div key={p.id} className="h-14 px-4 flex items-center gap-3 border-b border-white/5 last:border-0">
              <span className="size-8 shrink-0 rounded-lg grid place-items-center text-[11px] font-bold text-white" style={{ background: gradient(p.color) }}>
                {p.initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold truncate">{p.identity?.email}</div>
                <div className="text-[11px] text-t3 truncate">
                  {p.name}
                  {state.running.includes(p.id) && <span className="text-ok-text"> · lancé</span>}
                </div>
              </div>
              <IconButton icon={IdCard} label="Fiche et documents" onClick={() => onOpenSheet(p.id)} />
              <Button size="sm" icon={ExternalLink} loading={!!busy[p.id]} onClick={() => void open(p.id)}>
                Ouvrir Outlook
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
