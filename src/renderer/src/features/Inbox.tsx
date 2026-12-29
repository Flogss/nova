import { useEffect, useRef, useState } from 'react'
import { CheckCheck, EyeOff, FileDown, Paperclip, RefreshCw, Trash2 } from 'lucide-react'
import type { MailAction, MailContent, MailMessage, MailRef } from '../../../shared/types'
import { fmtDateTime, plural } from '../../../shared/format'
import { api, run, toast } from '../api'
import { Button, IconButton, Modal, cx } from '../ui'

const keyOf = (m: MailRef) => `${m.folder}:${m.uid}`
const PAGE = 10

/** Mails d'un domaine (ou d'une adresse) : lecture, sélection multiple, expéditeurs masqués. `profileOf` : profil où ouvrir les liens. */
export function Inbox({ domain, address, profileOf, onClose }: { domain: string; address?: string; profileOf: (address: string) => string | undefined; onClose: () => void }) {
  const [list, setList] = useState<MailMessage[]>()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<MailMessage>()
  const [body, setBody] = useState<MailContent>()
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(0)
  const current = useRef('')

  async function load() {
    setBusy(true)
    const l = await run(api.listMessages(domain, address))
    if (l) {
      setList(l)
      setPicked(new Set())
      setPage((p) => Math.min(p, Math.max(0, Math.ceil(l.length / PAGE) - 1)))
    } else setList((x) => x ?? [])
    setBusy(false)
  }
  useEffect(() => void load(), [])

  async function read(m: MailMessage) {
    current.current = keyOf(m)
    setOpen(m)
    setBody(undefined)
    const b = await run(api.readMessage(domain, { folder: m.folder, uid: m.uid }))
    if (current.current !== keyOf(m)) return // un autre mail a été ouvert entre-temps
    if (!b) return setOpen(undefined)
    setBody(b)
    setList((l) => l?.map((x) => (keyOf(x) === keyOf(m) ? { ...x, seen: true } : x)))
  }
  async function act(action: MailAction, ms: MailMessage[]) {
    setBusy(true)
    const n = await run(api.mailAction(domain, action, ms.map(({ folder, uid }) => ({ folder, uid }))))
    setBusy(false)
    if (n === undefined) return
    if (action === 'pdf') return toast(n ? 'success' : 'info', n ? plural(n, 'PDF enregistré', 'PDF enregistrés') : 'Aucun PDF dans ces mails')
    toast('success', plural(n, action === 'trash' ? 'mail mis à la corbeille' : 'mail marqué lu', action === 'trash' ? 'mails mis à la corbeille' : 'mails marqués lus'))
    if (action === 'trash') setOpen(undefined)
    await load()
  }
  async function hide(from: string) {
    if (!(await run(api.hideSender(from, true).then(() => true), `${from} masqué`))) return
    setOpen(undefined)
    await load()
  }

  const shown = (list ?? []).slice(page * PAGE, (page + 1) * PAGE)
  const pages = Math.max(1, Math.ceil((list?.length ?? 0) / PAGE))
  const selected = (list ?? []).filter((m) => picked.has(keyOf(m)))
  const allShown = shown.length > 0 && shown.every((m) => picked.has(keyOf(m)))
  const pick = (ms: MailMessage[], on: boolean) =>
    setPicked((s) => {
      const n = new Set(s)
      for (const m of ms) on ? n.add(keyOf(m)) : n.delete(keyOf(m))
      return n
    })

  return (
    <Modal open onClose={onClose} width={980} labelledBy="inbox-title">
      <div className="flex items-center gap-2 mb-3">
        <h2 id="inbox-title" className="text-[17px] font-[650] truncate flex-1">{address ?? `Tous les mails de ${domain}`}</h2>
        <IconButton icon={RefreshCw} label="Actualiser" disabled={busy} onClick={() => void load()} />
        <Button size="sm" onClick={onClose}>Fermer</Button>
      </div>
      <div className="flex items-center gap-2 h-9 mb-2 text-[12px] text-t2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={allShown} disabled={!shown.length} onChange={(e) => pick(shown, e.target.checked)} />
          {selected.length ? plural(selected.length, 'sélectionné', 'sélectionnés') : `Sélectionner les ${PAGE}`}
        </label>
        {selected.length > 0 && (
          <>
            <Button size="sm" icon={CheckCheck} disabled={busy} onClick={() => void act('seen', selected)}>Marquer lus</Button>
            <Button size="sm" icon={FileDown} disabled={busy} onClick={() => void act('pdf', selected)}>Récupérer les PDF</Button>
            <Button size="sm" icon={Trash2} disabled={busy} onClick={() => void act('trash', selected)}>Corbeille</Button>
          </>
        )}
      </div>
      <div className="flex gap-3 h-[520px]">
        <div className="w-[360px] shrink-0 flex flex-col">
          <div className="flex-1 overflow-y-auto rounded-xl border border-white/7">
            {!list || (busy && !list.length) ? (
              <p className="p-4 text-[13px] text-t2">Chargement…</p>
            ) : !shown.length ? (
              <p className="p-4 text-[13px] text-t2">Aucun mail.</p>
            ) : (
              shown.map((m) => (
                <div key={keyOf(m)} className={cx('flex gap-2.5 px-3 py-2 border-b border-white/5', open && keyOf(open) === keyOf(m) && 'bg-white/6')}>
                  <input type="checkbox" className="mt-1" aria-label={`Sélectionner « ${m.subject} »`} checked={picked.has(keyOf(m))} onChange={(e) => pick([m], e.target.checked)} />
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void read(m)}>
                    <div className={cx('text-[13px] truncate', m.seen ? 'text-t2' : 'font-semibold')}>{m.subject || '(sans objet)'}</div>
                    <div className="text-[11px] text-t3 truncate">
                      {m.spam && <span className="text-warn">Spam · </span>}
                      {m.fromName || m.from}
                      {!address && ` → ${m.to[0] ?? '?'}`}
                    </div>
                    <div className="text-[11px] text-t3 flex items-center gap-1">
                      {fmtDateTime(m.date)}
                      {m.pdf && <><Paperclip size={10} /> PDF</>}
                    </div>
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center justify-between pt-2 text-[12px] text-t2">
            <Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Précédents</Button>
            {page + 1} / {pages}
            <Button size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Suivants</Button>
          </div>
        </div>
        <div className="flex-1 min-w-0 flex flex-col">
          {!open ? (
            <p className="m-auto text-[13px] text-t3">Choisissez un mail.</p>
          ) : (
            <>
              <div className="flex items-start gap-1 mb-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold truncate">{open.subject || '(sans objet)'}</div>
                  <div className="text-[11px] text-t3 truncate">De {open.from} · à {open.to.join(', ')}</div>
                  {!!body?.attachments.length && <div className="text-[11px] text-t2 truncate">Pièces jointes : {body.attachments.join(', ')}</div>}
                </div>
                {open.pdf && <IconButton icon={FileDown} label="Récupérer les PDF" disabled={busy} onClick={() => void act('pdf', [open])} />}
                {open.from && <IconButton icon={EyeOff} label={`Masquer ${open.from}`} onClick={() => void hide(open.from)} />}
                <IconButton icon={Trash2} label="Mettre à la corbeille" disabled={busy} onClick={() => void act('trash', [open])} />
              </div>
              {body ? <Body body={body} profileId={open.to.map(profileOf).find(Boolean)} /> : <p className="m-auto text-[13px] text-t2">Chargement…</p>}
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** Mail affiché sans script (sandbox) ni image distante (CSP) : l'expéditeur ne voit ni l'ouverture ni l'IP. */
function Body({ body, profileId }: { body: MailContent; profileId?: string }) {
  function follow(e: MouseEvent) {
    const a = (e.target as Element).closest?.('a')
    if (!a) return
    e.preventDefault()
    if (!a.href.startsWith('https://')) return toast('info', 'Lien non sécurisé : ouvrez-le depuis le webmail')
    void run(profileId ? api.openInProfile(profileId, a.href) : api.openExternal(a.href))
  }
  if (!body.html) return <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white/4 p-3 text-[13px] font-sans select-text">{body.text || '(mail vide)'}</pre>
  return (
    <iframe
      title="Contenu du mail"
      sandbox="allow-same-origin"
      className="flex-1 w-full rounded-xl bg-white"
      srcDoc={body.html}
      onLoad={(e) => e.currentTarget.contentDocument?.addEventListener('click', follow)}
    />
  )
}
