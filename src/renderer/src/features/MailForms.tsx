import { useEffect, useState, type ReactNode } from 'react'
import { AtSign, Copy, ExternalLink, FolderOpen, Settings2, Unplug, X } from 'lucide-react'
import type { AppState } from '../../../shared/types'
import { newMails } from '../../../shared/derive'
import { plural } from '../../../shared/format'
import { api, errMsg, run, toast } from '../api'
import { Button, Field, Modal, ModalHeader, Toggle, cx, inputCls, type ConfirmOpts } from '../ui'

export const copyPassword = (domain: string) => run(api.copyMailboxPassword(domain).then(() => true), 'Mot de passe copié')
export const copyText = (text: string, done: string) => run(navigator.clipboard.writeText(text).then(() => true), done)

/** Domaine affiché dans l'onglet Mail. */
export function DomainForm({ initial = '', submit, onDone }: { initial?: string; submit: string; onDone?: () => void }) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    const ok = await run(api.updateSettings({ mailDomain: value }))
    setBusy(false)
    if (ok) onDone?.()
  }
  return (
    <form
      noValidate
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <input aria-label="Nom de domaine" className={inputCls} maxLength={253} value={value} onChange={(e) => setValue(e.target.value)} placeholder="mondomaine.fr" autoComplete="off" spellCheck={false} />
      <Button type="submit" size="lg" loading={busy} disabled={!value.trim()}>
        {submit}
      </Button>
    </form>
  )
}

/** Nouvelles adresses du domaine : un nom, ou une liste collée. */
export function NewAddressesModal({ open, domain, warning, state, onClose, onCreated }: { open: boolean; domain: string; warning?: string; state: AppState; onClose: () => void; onCreated: (emails: string[]) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState('')
  useEffect(() => {
    if (!open) return
    setText('')
    setRefused('')
  }, [open])

  // Même règle que l'enregistrement : ce qui est affiché est ce qui sera créé.
  let emails: string[] = []
  let problem = ''
  try {
    if (text.trim()) emails = newMails({ emails: text, domain }, state.mails, state.profiles)
  } catch (e) {
    problem = errMsg(e)
  }
  async function submit() {
    if (!text.trim() || busy) return
    if (problem) return setRefused(problem)
    setBusy(true)
    const n = await run(api.addMails({ emails: text, domain }))
    setBusy(false)
    if (!n) return
    toast('success', plural(n, 'adresse créée', 'adresses créées'))
    onCreated(emails)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} width={440} labelledBy="ma-title">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ModalHeader icon={AtSign} title="Nouvelle adresse" id="ma-title" />
        <Field label="Nom" htmlFor="ma-names" hint={`Le @${domain} est ajouté tout seul. Pour plusieurs adresses, séparez les noms par des virgules ou collez votre liste.`}>
          <textarea
            id="ma-names"
            autoFocus
            rows={3}
            maxLength={20_000}
            className={cx(inputCls, 'h-auto py-2.5 resize-none')}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setRefused('')
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              void submit()
            }}
            placeholder="arthur.dupont, carotte22"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <div className="mt-3 min-h-[52px] max-h-[132px] overflow-y-auto text-[13px]" aria-live="polite">
          {refused ? (
            <p className="text-warn">{refused}</p>
          ) : (
            emails.map((e) => (
              <div key={e} className="h-[26px] truncate">
                {e.slice(0, e.lastIndexOf('@'))}
                <span className="text-t3">{e.slice(e.lastIndexOf('@'))}</span>
              </div>
            ))
          )}
        </div>
        {warning && <p className="mt-2 text-[12px] leading-relaxed text-t2">{warning}</p>}
        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[110px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="brand" type="submit" className="flex-1" disabled={!text.trim()} loading={busy}>
            {emails.length > 1 ? `Créer ${emails.length} adresses` : "Créer l'adresse"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

/** Réglages de la boîte connectée. */
export function MailSettingsModal({ open, domain, state, onClose, onConfirm }: { open: boolean; domain: string; state: AppState; onClose: () => void; onConfirm: (o: ConfirmOpts) => void }) {
  const [busy, setBusy] = useState(false)
  const box = state.mailboxes.find((b) => b.domain === domain)
  async function autoPdf(on: boolean) {
    setBusy(true)
    await run(api.setAutoPdf(domain, on))
    setBusy(false)
  }
  return (
    <Modal open={open && !!box} onClose={onClose} width={520} labelledBy="ms-title">
      <ModalHeader icon={Settings2} title="Réglages du mail" id="ms-title" />
      <Line title="Enregistrer les PDF automatiquement" text="Chaque PDF reçu va dans les documents du profil relié à l'adresse, sinon dans un dossier à part.">
        <Toggle label="Enregistrer les PDF automatiquement" checked={!!box?.autoPdf} disabled={busy} onChange={(v) => void autoPdf(v)} />
      </Line>
      <Line title="PDF des adresses sans profil">
        <Button size="sm" icon={FolderOpen} onClick={() => void run(api.openMailPdfFolder())}>Ouvrir le dossier</Button>
      </Line>
      <Line title="Expéditeurs masqués" text={state.hiddenSenders.length ? undefined : 'Aucun. Pour en masquer un, ouvrez un de ses mails.'}>
        {state.hiddenSenders.length > 0 && (
          <div className="max-w-[260px] max-h-[92px] overflow-y-auto flex flex-wrap justify-end gap-1.5">
            {state.hiddenSenders.map((s) => (
              <button
                key={s}
                type="button"
                title={`Ne plus masquer ${s}`}
                className="max-w-full h-7 px-2.5 rounded-lg bg-white/6 text-[12px] text-t2 hover:text-t1 inline-flex items-center gap-1.5"
                onClick={() => void run(api.hideSender(s, false), `${s} de nouveau visible`)}
              >
                <span className="truncate">{s}</span>
                <X size={12} className="shrink-0" />
              </button>
            ))}
          </div>
        )}
      </Line>
      <Line title="Webmail IONOS" text={`Pour répondre à un mail ou voir ses images. Connectez-vous avec ${box?.user} et le mot de passe de la boîte.`} />
      <div className="-mt-1 mb-3.5 flex flex-wrap gap-2">
        <Button size="sm" icon={ExternalLink} onClick={() => void run(api.openWebmail(domain))}>Ouvrir le webmail</Button>
        <Button size="sm" icon={Copy} onClick={() => void copyText(box!.user, 'Identifiant copié')}>Copier l'identifiant</Button>
        <Button size="sm" icon={Copy} onClick={() => void copyPassword(domain)}>Copier le mot de passe</Button>
      </div>
      <Line title="Utiliser un autre domaine" />
      <div className="-mt-1 mb-3.5">
        <DomainForm submit="Continuer" onDone={onClose} />
      </div>
      <div className="flex justify-between pt-3.5 border-t border-white/7">
        <Button
          icon={Unplug}
          onClick={() => {
            onClose()
            onConfirm({
              title: `Déconnecter ${domain} ?`,
              message: "L'app oublie le mot de passe de la boîte. Copiez-le avant si vous pensez la reconnecter, sinon il faudra en mettre un nouveau chez IONOS. Vos mails et vos adresses sont gardés.",
              confirmLabel: 'Déconnecter',
              danger: true,
              onConfirm: () => run(api.disconnectMailbox(domain), 'Boîte déconnectée'),
            })
          }}
        >
          Déconnecter la boîte
        </Button>
        <Button onClick={onClose}>Fermer</Button>
      </div>
    </Modal>
  )
}

function Line({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="py-3.5 flex items-center gap-4 border-t border-white/7">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{title}</div>
        {text && <div className="mt-0.5 text-[12px] leading-snug text-t2 break-words">{text}</div>}
      </div>
      <div className="shrink-0 flex gap-2">{children}</div>
    </div>
  )
}
