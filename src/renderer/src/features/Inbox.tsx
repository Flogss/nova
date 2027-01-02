import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCheck, EyeOff, FileDown, MailOpen, Paperclip, RefreshCw, Reply, Send, Trash2, WifiOff, type LucideIcon } from 'lucide-react'
import type { MailAction, MailContent, MailMessage, MailRef, Profile } from '../../../shared/types'
import { initialsOf, isRefusal } from '../../../shared/derive'
import { fmtDateTime, fmtListDate, plural } from '../../../shared/format'
import { api, errMsg, run, toast } from '../api'
import { Button, EASE, IconButton, cx, gradient } from '../ui'
import { useSend } from './MailForms'

/** Une adresse : celle d'une fiche de profil, ou ajoutée dans l'onglet Mail (`mailId`), profil facultatif. */
export interface Address { key: string; email: string; profile?: Profile; note?: string; mailId?: string }

const keyOf = (m: MailRef) => `${m.folder}:${m.uid}`
const refOf = ({ folder, uid }: MailRef) => ({ folder, uid })

/** Pastille d'une adresse : couleur du profil relié, sinon grise. */
export function Tile({ a, className }: { a: Address; className?: string }) {
  return (
    <span className={cx('shrink-0 grid place-items-center font-bold', a.profile ? 'text-white' : 'bg-white/8 text-t2', className)} style={a.profile && { background: gradient(a.profile.color) }}>
      {a.profile?.initials ?? initialsOf(a.email.split('@')[0])}
    </span>
  )
}

/** Panneau vide : ce qui se passe et quoi faire. */
export function Blank({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="m-auto max-w-[380px] px-6 flex flex-col items-center text-center">
      <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
        <Icon size={20} />
      </div>
      <h3 className="mt-4 text-[17px] font-semibold">{title}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-t2">{text}</p>
      {children && <div className="mt-5 flex gap-2">{children}</div>}
    </div>
  )
}

let kept: Record<string, MailMessage[]> = {} // listes par domaine et par adresse, gardées quand on change d'onglet

/** Mails du domaine (et de l'adresse choisie, cherchée aussi au-delà des 200 derniers), relus chaque minute. Domaine vide : rien. */
export function useInbox(domain: string, address: string, hidden: string[]) {
  const [lists, setLists] = useState(kept)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const turn = useRef(0)
  const refused = useRef(false) // accès refusé : ne pas insister chaque minute, l'hébergeur pourrait bloquer la boîte
  const changes = useRef<((l: MailMessage[]) => MailMessage[])[]>([]) // faits ici depuis le début de la dernière relecture

  useEffect(() => void (kept = lists), [lists])
  async function refresh(quiet = false) {
    const me = ++turn.current
    changes.current = []
    setBusy(!quiet)
    let problem = ''
    try {
      for (const key of address ? [address, domain] : [domain]) {
        const { list: read, error = '' } = await api.listMessages(domain, key === domain ? undefined : key)
        if (turn.current !== me) return
        problem = error
        const l = changes.current.reduce((x, f) => f(x), read)
        // Celle du domaine est la plus fraîche : les listes des autres adresses, plus vieilles, s'effacent devant elle.
        setLists((x) => (key === domain ? { [domain]: l, ...(address && { [address]: x[address] }) } : { ...x, [key]: l }))
      }
    } catch (e) {
      if (turn.current !== me) return
      problem = errMsg(e)
    }
    setError(problem)
    refused.current = isRefusal(problem)
    setBusy(false)
  }
  useEffect(() => {
    if (!domain) return
    void refresh()
    const t = setInterval(() => {
      if (!document.hidden && !refused.current) void refresh(true)
    }, 60_000)
    return () => {
      turn.current++
      clearInterval(t)
    }
  }, [domain, address, hidden.length])

  /** Changement fait ici. Une relecture partie avant ne le connaît pas : il sera réappliqué à son résultat. */
  function patch(f: (l: MailMessage[]) => MailMessage[]) {
    changes.current.push(f)
    setLists((x) => Object.fromEntries(Object.entries(x).map(([k, l]) => [k, f(l)])))
  }
  const shown = (l?: MailMessage[]) => l?.filter((m) => !hidden.includes(m.from))
  const all = shown(lists[domain])
  const unread = (email?: string) => (all ?? []).filter((m) => !m.seen && !m.spam && (!email || m.to.includes(email))).length
  return { list: address ? (shown(lists[address]) ?? all?.filter((m) => (m.sent ? m.from === address : m.to.includes(address)))) : all, unread, busy, error, refresh, patch }
}

const replies = new Map<string, string>() // réponses pas encore envoyées, par mail

/** Liste et lecture. `address` vide : tous les mails du domaine, avec leur destinataire. `resend` : on peut répondre d'ici. */
export function Messages({ domain, address, addresses, inbox, resend }: { domain: string; address: string; addresses: Address[]; inbox: ReturnType<typeof useInbox>; resend: boolean }) {
  const { list, busy, error, refresh, patch } = inbox
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<MailMessage>()
  const [body, setBody] = useState<MailContent>()
  const [replying, setReplying] = useState(false)
  const [acting, setActing] = useState(false)
  const reading = useRef('')
  const lastTick = useRef('')
  const owner = (emails: string[]) => addresses.find((a) => a.profile && emails.includes(a.email.toLowerCase()))?.profile
  /** Notre adresse dans ce mail : l'expéditeur d'un mail envoyé, le destinataire d'un mail reçu. */
  const ours = (m: MailMessage) => (m.sent ? m.from : (m.to.find((t) => (address ? t === address : t.endsWith(`@${domain}`))) ?? m.to[0]))
  /** Nom court pour ce domaine, adresse entière sinon (copie cachée, liste de diffusion). */
  const recipient = (m: MailMessage) => ({ name: ours(m)?.replace(`@${domain}`, '') ?? 'destinataire caché', profile: owner(m.sent ? [m.from] : m.to) })
  const selected = (list ?? []).filter((m) => ticked.has(keyOf(m)))

  async function read(m: MailMessage) {
    const key = keyOf(m)
    reading.current = key
    setOpen(m)
    setBody(undefined)
    setReplying(replies.has(`${domain} ${key}`))
    const b = await run(api.readMessage(domain, refOf(m)))
    if (b && !m.seen) patch((l) => l.map((x) => (keyOf(x) === key ? { ...x, seen: true } : x)))
    if (reading.current !== key) return // un autre mail a été ouvert entre-temps
    if (b) setBody(b)
    else setOpen(undefined)
  }
  async function act(action: MailAction, ms: MailMessage[]) {
    setActing(true)
    const n = await run(api.mailAction(domain, action, ms.map(refOf)))
    setActing(false)
    if (n === undefined) return
    if (action === 'pdf') {
      const profile = ms.length === 1 && owner(ms[0].to)
      const where = ms.length > 1 ? '' : profile ? ` dans les documents de ${profile.name}` : ' dans le dossier des PDF'
      return toast(n ? 'success' : 'info', n ? plural(n, 'PDF enregistré', 'PDF enregistrés') + where : 'Aucun PDF dans ces mails')
    }
    const keys = new Set(ms.map(keyOf))
    setTicked(new Set())
    if (action === 'seen') patch((l) => l.map((x) => (keys.has(keyOf(x)) ? { ...x, seen: true } : x)))
    else {
      patch((l) => l.filter((x) => !keys.has(keyOf(x))))
      if (open && keys.has(keyOf(open))) setOpen(undefined)
    }
    toast('success', action === 'trash' ? plural(n, 'mail mis à la corbeille', 'mails mis à la corbeille') : plural(n, 'mail marqué comme lu', 'mails marqués comme lus'))
  }
  async function hide(from: string) {
    if (await run(api.hideSender(from, true).then(() => true), `${from} masqué`)) setOpen(undefined)
  }
  /** Maj + clic : tout ce qui est entre la dernière case et celle-ci. */
  function tick(m: MailMessage, on: boolean, range = false) {
    const i = list!.indexOf(m)
    const from = range ? list!.findIndex((x) => keyOf(x) === lastTick.current) : -1
    lastTick.current = keyOf(m)
    const keys = (from < 0 ? [m] : list!.slice(Math.min(from, i), Math.max(from, i) + 1)).map(keyOf)
    setTicked((s) => new Set(on ? [...s, ...keys] : [...s].filter((k) => !keys.includes(k))))
  }

  const trouble =
    error +
    (!isRefusal(error) ? '' : resend ? '. Elle se remplace dans les réglages du mail, en haut à droite.' : '. Si vous avez changé ce mot de passe chez IONOS, déconnectez la boîte dans les réglages du mail, puis reconnectez-la.')
  if (error && !list?.length)
    return (
      <Blank icon={WifiOff} title="Mails indisponibles" text={trouble}>
        <Button icon={RefreshCw} loading={busy} onClick={() => void refresh()}>Réessayer</Button>
      </Blank>
    )
  if (list && !list.length)
    return (
      <Blank
        icon={MailOpen}
        title="Aucun mail pour l'instant"
        text={address ? 'Cette adresse est prête. Donnez-la : les mails reçus arrivent ici.' : 'Créez une adresse et donnez-la : les mails reçus arrivent ici.'}
      >
        <Button icon={RefreshCw} loading={busy} onClick={() => void refresh()}>Actualiser</Button>
      </Blank>
    )
  return (
    <div className="flex-1 min-h-0 flex">
      <div className="w-[270px] min-[1200px]:w-[316px] shrink-0 border-r border-white/7 flex flex-col">
        <div className="h-10 shrink-0 pl-[11px] pr-1.5 flex items-center gap-2.5 border-b border-white/7 text-[12px] text-t2">
          <input
            type="checkbox"
            className="size-3.5 accent-brand"
            aria-label="Tout sélectionner"
            title="Tout sélectionner"
            disabled={!list}
            checked={!!list && selected.length === list.length}
            ref={(el) => void (el && (el.indeterminate = selected.length > 0 && selected.length < (list?.length ?? 0)))}
            onChange={(e) => setTicked(new Set(e.target.checked ? list!.map(keyOf) : []))}
          />
          <span className="flex-1 tnum">{selected.length ? plural(selected.length, 'sélectionné', 'sélectionnés') : list && plural(list.length, 'mail', 'mails')}</span>
          <IconButton icon={RefreshCw} label="Actualiser" disabled={busy} className={cx(busy && '[&>svg]:animate-spin')} onClick={() => void refresh()} />
        </div>
        {error && (
          <div role="alert" className="shrink-0 px-3 py-2 text-[12px] leading-snug bg-danger/10 border-b border-danger/25">
            {trouble}
          </div>
        )}
        <ul className="flex-1 overflow-y-auto">
          {list
            ? list.map((m) => (
                <Row
                  key={keyOf(m)}
                  m={m}
                  to={address ? undefined : recipient(m)}
                  current={!selected.length && !!open && keyOf(open) === keyOf(m)}
                  ticked={ticked.has(keyOf(m))}
                  ticking={selected.length > 0}
                  onTick={(on, range) => tick(m, on, range)}
                  onOpen={() => void read(m)}
                />
              ))
            : Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="pl-9 pr-4 py-4 border-b border-white/5 pulse-dot">
                  <div className="h-2.5 w-2/5 rounded bg-white/10" />
                  <div className="mt-3 h-2.5 w-4/5 rounded bg-white/6" />
                </li>
              ))}
        </ul>
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        {selected.length ? (
          <div className="m-auto w-[270px] max-w-full px-4 flex flex-col gap-2 text-center">
            <Pile n={selected.length} />
            <h3 className="mt-3 mb-3 text-[17px] font-semibold tnum">{plural(selected.length, 'mail sélectionné', 'mails sélectionnés')}</h3>
            <Button size="lg" icon={CheckCheck} disabled={acting} onClick={() => void act('seen', selected)}>Marquer comme lus</Button>
            <Button size="lg" icon={FileDown} disabled={acting || !selected.some((m) => m.pdf)} onClick={() => void act('pdf', selected)}>Enregistrer les PDF</Button>
            <Button size="lg" icon={Trash2} disabled={acting} onClick={() => void act('trash', selected)}>Mettre à la corbeille</Button>
            <button type="button" className="mt-1.5 h-8 text-[12px] text-t2 hover:text-t1" onClick={() => setTicked(new Set())}>
              Annuler la sélection
            </button>
          </div>
        ) : open ? (
          <article className="flex-1 min-h-0 flex flex-col overflow-y-auto" aria-label="Mail ouvert">
            <header className="shrink-0 px-5 pt-4 pb-3.5">
              <h3 className="text-[16px] leading-snug font-semibold select-text">{open.subject || '(sans objet)'}</h3>
              {/* L'adresse de l'expéditeur en entier : c'est elle qui trahit un faux mail. */}
              <div className="mt-2 text-[12px] break-words select-text">
                {open.fromName && <span className="font-medium">{open.fromName} </span>}
                <span className="text-t2">{open.from}</span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-3 text-[12px] text-t3">
                <span className="min-w-0 flex-1 truncate select-text">à {open.to.join(', ')}</span>
                <time className="shrink-0 tnum">{fmtDateTime(open.date)}</time>
              </div>
              {!!body?.attachments.length && (
                <div className="mt-2 flex items-center gap-1.5 text-[12px] text-t2">
                  <Paperclip size={12} className="shrink-0" />
                  <span className="truncate">{body.attachments.join(', ')}</span>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {resend && !open.sent && !replying && <Button size="sm" variant="brand" icon={Reply} disabled={!(body?.replyTo || (body && open.from))} onClick={() => setReplying(true)}>Répondre</Button>}
                {open.pdf && <Button size="sm" icon={FileDown} disabled={acting} onClick={() => void act('pdf', [open])}>Enregistrer les PDF</Button>}
                {open.from && !open.sent && <Button size="sm" icon={EyeOff} onClick={() => void hide(open.from)}>Masquer l'expéditeur</Button>}
                <Button size="sm" icon={Trash2} title="Mettre à la corbeille" disabled={acting} onClick={() => void act('trash', [open])}>Corbeille</Button>
              </div>
            </header>
            {body ? <Body key={keyOf(open)} body={body} profileId={owner(open.to)?.id} /> : <div className="flex-1 mx-3 mb-3 rounded-[10px] bg-white/6 pulse-dot" />}
            {body && replying && !open.sent && (
              <Answer
                key={`reply ${keyOf(open)}`}
                domain={domain}
                mail={open}
                from={ours(open)}
                to={body.replyTo || open.from}
                onClose={() => setReplying(false)}
                onSent={() => void refresh(true)}
              />
            )}
          </article>
        ) : (
          <p className="m-auto text-[13px] text-t3">Choisissez un mail à lire</p>
        )}
      </div>
    </div>
  )
}

/** Réponse écrite sous le mail. Fermée sans envoyer, elle revient avec le mail. */
function Answer({ domain, mail, from, to, onClose, onSent }: { domain: string; mail: MailMessage; from: string; to: string; onClose: () => void; onSent: () => void }) {
  const key = `${domain} ${keyOf(mail)}`
  const [text, setText] = useState(replies.get(key) ?? '')
  const { busy, send } = useSend(domain)
  async function submit() {
    const subject = (/^re\s*:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject}`).slice(0, 250)
    if (!(await send({ from, to: [to], subject, text, reply: refOf(mail) }))) return
    replies.delete(key)
    onClose()
    onSent()
  }
  return (
    <form
      noValidate
      aria-label="Réponse"
      ref={(el) => el?.scrollIntoView({ block: 'nearest' })}
      className="shrink-0 mx-3 mb-3 rounded-[10px] bg-input border border-white/10 focus-within:border-white/25"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {/* L'adresse en entier : un mail peut demander une réponse ailleurs que chez son expéditeur. */}
      <p className="px-3.5 pt-3 text-[12px] text-t2 break-words">
        À <span className="text-t1">{to}</span> depuis <span className="text-t1">{from}</span>
      </p>
      <textarea
        aria-label="Votre réponse"
        autoFocus
        rows={5}
        maxLength={100_000}
        className="block w-full resize-none bg-transparent px-3.5 py-2 text-[13px] leading-relaxed placeholder:text-t3 outline-none"
        placeholder="Votre réponse"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          if (e.target.value.trim()) replies.set(key, e.target.value)
          else replies.delete(key)
        }}
      />
      <div className="px-2.5 pb-2.5 flex justify-end gap-2">
        <Button onClick={onClose}>Fermer</Button>
        <Button type="submit" variant="brand" icon={Send} loading={busy} disabled={!text.trim()}>Envoyer</Button>
      </div>
    </form>
  )
}

/** `to` : notre adresse, affichée dans la vue de tout le domaine. `ticking` : un clic coche au lieu d'ouvrir. */
function Row({ m, to, current, ticked, ticking, onTick, onOpen }: { m: MailMessage; to?: { name: string; profile?: Profile }; current: boolean; ticked: boolean; ticking: boolean; onTick: (on: boolean, range: boolean) => void; onOpen: () => void }) {
  return (
    <li className={cx('group relative border-b border-white/5', ticked ? 'bg-white/6' : current ? 'bg-white/8' : 'hover:bg-white/4')}>
      <label className="absolute inset-y-0 left-0 w-9 grid place-items-center">
        {!m.seen && !ticking && <span className="absolute size-2 rounded-full bg-brand group-hover:opacity-0" />}
        <input
          type="checkbox"
          className={cx('size-3.5 accent-brand', !ticking && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}
          aria-label={`Sélectionner « ${m.subject || 'sans objet'} »`}
          title="Maj + clic pour en sélectionner plusieurs d'un coup"
          checked={ticked}
          onChange={(e) => onTick(e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)}
        />
      </label>
      <button type="button" className="block w-full pl-9 pr-3.5 py-2.5 text-left" onClick={(e) => (ticking ? onTick(!ticked, e.shiftKey) : onOpen())}>
        <div className="flex items-baseline gap-2">
          <span className={cx('min-w-0 flex-1 truncate text-[13px]', m.seen ? 'text-t1/80' : 'font-semibold')}>{m.sent ? `À ${m.to.join(', ')}` : m.fromName || m.from}</span>
          <time className="shrink-0 text-[11px] text-t3 tnum">{fmtListDate(m.date)}</time>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[12px]">
          <span className={cx('min-w-0 flex-1 truncate', m.seen && 'text-t2')}>{m.subject || '(sans objet)'}</span>
          {m.spam && <span className="shrink-0 text-[11px] text-warn">Spam</span>}
          {m.sent && <span className="shrink-0 text-[11px] text-t2">Envoyé</span>}
          {m.pdf && (
            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] text-t2">
              <Paperclip size={10} /> PDF
            </span>
          )}
        </div>
        {to && (
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-t3">
            <span className="size-2 shrink-0 rounded-[3px] bg-white/20" style={to.profile && { background: gradient(to.profile.color) }} />
            <span className="truncate">{to.name}</span>
          </div>
        )}
        {!m.seen && <span className="sr-only">Non lu</span>}
      </button>
    </li>
  )
}

const TILT = [-5, 4, -2, 6, -1]
/** Une feuille de plus sur la pile à chaque mail coché (5 à l'écran au plus). */
function Pile({ n }: { n: number }) {
  return (
    <div className="relative mx-auto h-[104px] w-[116px]" aria-hidden>
      <AnimatePresence>
        {TILT.slice(0, n).map((rotate, i) => (
          <motion.div
            key={i}
            className="absolute inset-x-0 bottom-0 h-[72px] rounded-[7px] bg-t1 p-3 space-y-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.35)]"
            initial={{ opacity: 0, y: -34 - i * 5, rotate }}
            animate={{ opacity: 1, y: -i * 5, rotate }}
            exit={{ opacity: 0, y: -34 - i * 5 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            <div className="h-1.5 w-1/2 rounded-full bg-black/25" />
            <div className="h-1.5 rounded-full bg-black/10" />
            <div className="h-1.5 w-4/5 rounded-full bg-black/10" />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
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
  function ready(f: HTMLIFrameElement) {
    const d = f.contentDocument
    if (!d) return
    d.addEventListener('click', follow)
    const base = d.createElement('style') // en premier : le style du mail passe devant
    base.textContent = 'body{margin:20px;font:14px/1.55 system-ui,sans-serif;color:#1c1f26}'
    d.head.prepend(base)
    // Mail plus large que le volet : réduit pour tenir sans défilement de côté, de moitié au plus.
    const w = d.documentElement.scrollWidth
    if (w > f.clientWidth) d.documentElement.style.zoom = String(Math.max(0.5, f.clientWidth / w))
  }
  const sheet = 'flex-1 min-h-[170px] mx-3 mb-3 rounded-[10px] bg-white' // hauteur gardée pendant qu'on répond
  if (!body.html) return <pre className={cx(sheet, 'overflow-auto whitespace-pre-wrap break-words p-5 text-[14px] leading-[1.55] text-[#1c1f26] font-sans select-text')}>{body.text || '(mail vide)'}</pre>
  return <iframe title="Contenu du mail" sandbox="allow-same-origin" className={sheet} srcDoc={body.html} onLoad={(e) => ready(e.currentTarget)} />
}
