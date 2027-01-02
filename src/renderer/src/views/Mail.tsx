import { useRef, useState } from 'react'
import { ChevronDown, Copy, ExternalLink, IdCard, Inbox, Mail, PenLine, Plus, Settings2, Trash2 } from 'lucide-react'
import type { AppState } from '../../../shared/types'
import { GMAIL_URL } from '../../../shared/constants'
import { webmailOf } from '../../../shared/derive'
import { api, run } from '../api'
import { Blank, Messages, Tile, useInbox, type Address } from '../features/Inbox'
import { ComposeModal, MailSettingsModal, NewAddressesModal, copyText } from '../features/MailForms'
import { MailSetup } from '../features/MailSetup'
import { Button, IconButton, PageHeader, cx, type ConfirmOpts } from '../ui'

const domainOf = (a: Address) => a.email.split('@')[1].toLowerCase()
const titleOf = (a: Address) => a.email + (a.note ? ` (${a.note})` : '')

/**
 * Mails d'un domaine à soi : adresses à gauche, mails au milieu, lecture à droite.
 * Resend reçoit et envoie pour tous les noms du domaine (ou une boîte IONOS, en lecture). Avant la connexion : la mise en route.
 */
export function MailView({ state, onOpenSheet, onConfirm }: { state: AppState; onOpenSheet: (id: string) => void; onConfirm: (o: ConfirmOpts) => void }) {
  const [selected, setSelected] = useState('') // adresse en minuscules ; '' : tous les mails
  const [modal, setModal] = useState<'new' | 'settings' | 'compose'>()
  const domain = state.settings.mailDomain ?? state.mailboxes[0]?.domain ?? ''
  const box = state.mailboxes.find((b) => b.domain === domain)
  const connected = state.mailboxes.filter((b) => !b.pending).map((b) => b.domain)
  const ready = connected.includes(domain)
  const sends = ready && !!box?.resend
  const wasImap = useRef('') // boîte IONOS connectée ici : une fois déconnectée, elle existe toujours
  if (ready && !sends) wasImap.current = domain

  const byId = new Map(state.profiles.map((p) => [p.id, p]))
  const addresses: Address[] = [
    ...state.profiles.flatMap((p) => (p.identity?.email ? [{ key: `p:${p.id}`, email: p.identity.email, profile: p }] : [])),
    ...state.mails.map((m) => ({ key: m.id, email: m.email, profile: m.profileId ? byId.get(m.profileId) : undefined, note: m.note, mailId: m.id })),
  ].sort((a, b) => a.email.localeCompare(b.email))
  const mine = addresses.filter((a) => domainOf(a) === domain)
  const others = addresses.filter((a) => domainOf(a) !== domain && !connected.includes(domainOf(a)))
  const current = [...mine, ...others].find((a) => a.email.toLowerCase() === selected)
  const elsewhere = !!current && others.includes(current)
  const address = current && !elsewhere ? selected : ''
  const inbox = useInbox(ready ? domain : '', address, state.hiddenSenders)

  return (
    <div className="h-[calc(100vh-92px)] flex flex-col">
      <PageHeader eyebrow="Espace de travail" title="Mail">
        {ready && <IconButton icon={Settings2} label="Réglages du mail" className="size-[34px]" onClick={() => setModal('settings')} />}
        {domain && (
          <Button variant={ready && !sends ? 'brand' : 'ghost'} icon={Plus} onClick={() => setModal('new')}>
            Nouvelle adresse
          </Button>
        )}
        {sends && (
          <Button variant="brand" icon={PenLine} onClick={() => setModal(mine.length ? 'compose' : 'new')}>
            Écrire
          </Button>
        )}
      </PageHeader>

      <div className="flex-1 min-h-0 flex rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden">
        {(addresses.length > 0 || connected.length > 0) && (
          <nav aria-label="Adresses" className="w-[200px] min-[1200px]:w-[224px] shrink-0 flex flex-col bg-black/20 border-r border-white/7">
            <div className="h-16 shrink-0 px-4 flex items-center gap-2.5 border-b border-white/7">
              <span className={cx('size-2 shrink-0 rounded-full', !ready ? 'bg-t3' : inbox.error ? 'bg-danger' : 'bg-ok')} title={!ready ? 'Mise en route à terminer' : inbox.error || 'Domaine connecté'} />
              {connected.length > (ready ? 1 : 0) ? (
                <div className="relative min-w-0 flex-1">
                  <select
                    aria-label="Domaine affiché"
                    className="w-full pr-5 bg-transparent text-[13px] font-semibold truncate outline-none focus-visible:underline"
                    value={domain}
                    onChange={(e) => {
                      setSelected('')
                      void run(api.updateSettings({ mailDomain: e.target.value }))
                    }}
                  >
                    {[...new Set([domain, ...connected])].sort().map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-0 top-1/2 -translate-y-1/2 text-t3 pointer-events-none" />
                </div>
              ) : (
                <span className="truncate text-[13px] font-semibold">{domain || 'Aucun domaine'}</span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              <Item active={!current} unread={inbox.unread()} label={ready ? 'Tous les mails' : 'Mise en route'} onClick={() => setSelected('')}>
                <span className="size-[22px] shrink-0 grid place-items-center">
                  <Inbox size={16} strokeWidth={1.75} />
                </span>
              </Item>
              {mine.map((a) => (
                <Item key={a.key} active={current === a} unread={inbox.unread(a.email.toLowerCase())} label={a.email.split('@')[0]} title={titleOf(a)} onClick={() => setSelected(a.email.toLowerCase())}>
                  <Tile a={a} className="size-[22px] rounded-[7px] text-[9px]" />
                </Item>
              ))}
              {others.length > 0 && <div className="px-2 pt-4 pb-1.5 text-[11px] font-medium text-t3">Autres adresses</div>}
              {others.map((a) => (
                <Item key={a.key} active={current === a} label={a.email} title={titleOf(a)} onClick={() => setSelected(a.email.toLowerCase())}>
                  <Tile a={a} className="size-[22px] rounded-[7px] text-[9px]" />
                </Item>
              ))}
            </div>
          </nav>
        )}
        <section className="flex-1 min-w-0 flex flex-col">
          {current ? (
            <AddressBar key={current.key} a={current} state={state} onOpenSheet={onOpenSheet} />
          ) : (
            ready && (
              <header className="h-16 shrink-0 px-5 flex flex-col justify-center border-b border-white/7">
                <h2 className="text-[15px] font-semibold">Tous les mails</h2>
                <p className="mt-0.5 text-[12px] text-t2 truncate">
                  {box?.user.startsWith('*@') ? `Tout ce qui arrive sur @${domain}, même à un nom que vous n'avez pas créé` : `Reçus par ${box?.user}. Pour recevoir tous les noms, connectez *@${domain}`}
                </p>
              </header>
            )
          )}
          {elsewhere ? (
            <Webmail key={current!.key} a={current!} />
          ) : ready ? (
            <Messages key={`${domain} ${address}`} domain={domain} address={address} addresses={addresses} inbox={inbox} resend={sends} />
          ) : (
            <MailSetup key={domain} domain={domain} pending={!!box?.pending} known={state.mailboxes.some((b) => b.resend && b.domain !== domain)} imap={wasImap.current === domain} />
          )}
        </section>
      </div>

      <NewAddressesModal
        open={modal === 'new'}
        domain={domain}
        warning={!ready ? `Utilisable une fois la mise en route de ${domain} terminée.` : box?.user.startsWith('*@') ? undefined : `La boîte connectée ne reçoit que ${box?.user}. Pour recevoir tous les noms, connectez *@${domain}.`}
        state={state}
        onClose={() => setModal(undefined)}
        onCreated={(emails) => setSelected(emails.length === 1 ? emails[0].toLowerCase() : '')}
      />
      <ComposeModal
        open={modal === 'compose'}
        domain={domain}
        from={address || (mine[0]?.email.toLowerCase() ?? '')}
        addresses={mine.map((a) => a.email.toLowerCase())}
        onClose={() => setModal(undefined)}
        onSent={() => void inbox.refresh(true)}
      />
      <MailSettingsModal open={modal === 'settings'} domain={domain} state={state} onClose={() => setModal(undefined)} onConfirm={onConfirm} />
    </div>
  )
}

function Item({ active, unread = 0, label, title, onClick, children }: { active: boolean; unread?: number; label: string; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-current={active ? 'true' : undefined}
      title={title}
      onClick={onClick}
      className={cx('w-full h-9 px-2 rounded-[9px] flex items-center gap-2.5 text-left text-[13px] transition-colors', active ? 'bg-white/8 text-t1' : 'text-t2 hover:bg-white/4 hover:text-t1')}
    >
      {children}
      <span className={cx('min-w-0 flex-1 truncate', unread > 0 && 'font-semibold text-t1')}>{label}</span>
      {unread > 0 && (
        <span className="shrink-0 text-[12px] font-semibold text-brand tnum" aria-label={`${unread} non lus`}>
          {unread}
        </span>
      )}
    </button>
  )
}

/** Adresse choisie : la copier, la relier à un profil, la retirer de la liste. */
function AddressBar({ a, state, onOpenSheet }: { a: Address; state: AppState; onOpenSheet: (id: string) => void }) {
  const { mailId, profile } = a
  return (
    <header className="h-16 shrink-0 pl-5 pr-3 flex items-center gap-3 border-b border-white/7">
      <Tile a={a} className="size-9 rounded-[10px] text-[12px]" />
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold truncate select-text" title={a.email}>{a.email}</h2>
        {mailId ? (
          <input
            aria-label="Note"
            className="block w-full bg-transparent text-[12px] text-t2 placeholder:text-t3 outline-none border-b border-transparent focus:border-white/25"
            maxLength={120}
            defaultValue={a.note}
            placeholder="Ajouter une note"
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              if (e.target.value.trim() !== (a.note ?? '')) void run(api.updateMail(mailId, { note: e.target.value }))
            }}
          />
        ) : (
          <p className="text-[12px] text-t2 truncate">Adresse de la fiche de {profile!.name}</p>
        )}
      </div>
      <Button size="sm" icon={Copy} onClick={() => void copyText(a.email, 'Adresse copiée')}>
        Copier
      </Button>
      {mailId && (
        <div className="relative w-[136px] min-[1200px]:w-[160px] shrink-0">
          <select
            aria-label="Profil relié"
            title="Profil relié : ses liens s'ouvrent dans son Chrome, ses PDF vont dans ses documents"
            className="h-7 w-full rounded-lg bg-white/5 hover:bg-white/8 pl-2.5 pr-7 text-xs font-medium truncate outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            value={profile?.id ?? ''}
            onChange={(e) => void run(api.updateMail(mailId, { profileId: e.target.value || null }))}
          >
            <option value="">Aucun profil</option>
            {state.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-t3 pointer-events-none" />
        </div>
      )}
      <div className="shrink-0 flex">
        {profile && <IconButton icon={IdCard} label={`Fiche de ${profile.name}`} onClick={() => onOpenSheet(profile.id)} />}
        {mailId && <IconButton icon={Trash2} label="Retirer de la liste" onClick={() => void run(api.deleteMail(mailId).then(() => true), 'Adresse retirée de la liste')} />}
      </div>
    </header>
  )
}

/** Adresse d'un autre domaine : ses mails se lisent dans son webmail. */
function Webmail({ a }: { a: Address }) {
  const [busy, setBusy] = useState(false)
  const url = webmailOf(domainOf(a))
  const name = !url ? 'le webmail' : url === GMAIL_URL ? 'Gmail' : 'Outlook'
  async function open() {
    setBusy(true)
    await run(api.openMail(a.mailId ?? a.profile!.id))
    setBusy(false)
  }
  return (
    <Blank
      icon={Mail}
      title={url ? `Cette adresse se lit dans ${name}` : 'Cette adresse se lit dans son webmail'}
      text={a.profile ? `Il s'ouvre dans le Chrome de « ${a.profile.name} », avec sa connexion.` : "Il s'ouvre dans une fenêtre de l'app, avec la connexion de l'ordinateur."}
    >
      <Button variant="brand" icon={ExternalLink} loading={busy} onClick={() => void open()}>
        Ouvrir {name}
      </Button>
    </Blank>
  )
}
