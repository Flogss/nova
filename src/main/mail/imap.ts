import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow'
import PostalMime from 'postal-mime'
import type { MailContent, MailMessage, MailRef } from '../../shared/types'

export interface ImapServer { host: string; port: number; secure: boolean }
export interface ImapLogin extends ImapServer { user: string; pass: string }
export const IONOS_IMAP: ImapServer = { host: 'imap.ionos.fr', port: 993, secure: true }

/** Une connexion par action. shortcut: environ 1 s de connexion à chaque fois, à garder ouverte si ça gêne. */
export async function withImap<T>(login: ImapLogin, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const { host, port, secure, user, pass } = login
  const c = new ImapFlow({ host, port, secure, auth: { user, pass }, logger: false, connectionTimeout: 15_000 })
  c.on('error', () => {}) // l'erreur remonte déjà par l'appel en cours
  try {
    await c.connect()
  } catch (e) {
    c.close()
    if ((e as { authenticationFailed?: boolean }).authenticationFailed) throw new Error('Connexion refusée par le serveur mail : adresse ou mot de passe incorrect')
    throw new Error('Serveur mail injoignable : vérifiez la connexion internet')
  }
  try {
    return await fn(c)
  } finally {
    await c.logout().catch(() => c.close())
  }
}

async function inFolder<T>(c: ImapFlow, folder: string, fn: () => Promise<T>): Promise<T> {
  const lock = await c.getMailboxLock(folder)
  try {
    return await fn()
  } finally {
    lock.release()
  }
}

const special = async (c: ImapFlow, use: string) => (await c.list()).find((f) => f.specialUse === use)?.path
const isPdf = (type = '', name = '') => type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(name)
const hasPdf = (n?: MessageStructureObject): boolean =>
  !!n && (isPdf(n.type, n.dispositionParameters?.filename ?? n.parameters?.name) || (n.childNodes ?? []).some(hasPdf))

const summary = (folder: string, spam: boolean, m: FetchMessageObject): MailMessage => ({
  folder, uid: m.uid, spam, seen: m.flags?.has('\\Seen') ?? false, pdf: hasPdf(m.bodyStructure),
  from: m.envelope?.from?.[0]?.address?.toLowerCase() ?? '', fromName: m.envelope?.from?.[0]?.name || undefined,
  to: [...(m.envelope?.to ?? []), ...(m.envelope?.cc ?? [])].flatMap((a) => (a.address ? [a.address.toLowerCase()] : [])),
  subject: m.envelope?.subject ?? '', date: new Date(m.envelope?.date ?? m.internalDate ?? 0).toISOString(),
})
const FIELDS = { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true } as const

/** Derniers messages (réception et spam), les plus récents d'abord ; `address` : seulement ceux reçus par cette adresse. */
export async function listMessages(c: ImapFlow, address?: string): Promise<MailMessage[]> {
  const junk = await special(c, '\\Junk')
  const out: MailMessage[] = []
  for (const folder of junk ? ['INBOX', junk] : ['INBOX']) {
    await inFolder(c, folder, async () => {
      const uids = (await c.search(address ? { or: [{ to: address }, { cc: address }] } : { all: true }, { uid: true })) || []
      const last = uids.sort((a, b) => a - b).slice(-200)
      if (last.length) for (const m of await c.fetchAll(last, FIELDS, { uid: true })) out.push(summary(folder, folder === junk, m))
    })
  }
  // La recherche IMAP est « contient » : dupont@… trouverait aussi arthur.dupont@….
  return out.filter((m) => !address || m.to.includes(address.toLowerCase())).sort((a, b) => b.date.localeCompare(a.date))
}

async function parse(c: ImapFlow, uid: number) {
  const m = await c.fetchOne(uid, { source: true }, { uid: true })
  if (!m || !m.source) throw new Error('Mail introuvable')
  return PostalMime.parse(m.source)
}

export const readMessage = (c: ImapFlow, ref: MailRef): Promise<MailContent> =>
  inFolder(c, ref.folder, async () => {
    const p = await parse(c, ref.uid)
    await c.messageFlagsAdd(ref.uid, ['\\Seen'], { uid: true })
    // <link rel="dns-prefetch"> échappe à la CSP et trahirait l'ouverture du mail : remplacé par une balise sans effet, lue pareil par le navigateur.
    return { html: p.html?.replace(/<link\b/gi, '<basefont'), text: p.text, attachments: p.attachments.flatMap((a) => (a.filename ? [a.filename] : [])) }
  })

const byFolder = (refs: MailRef[]) => {
  const map = new Map<string, number[]>()
  for (const r of refs) map.set(r.folder, [...(map.get(r.folder) ?? []), r.uid])
  return map
}

export async function markSeen(c: ImapFlow, refs: MailRef[]) {
  for (const [folder, uids] of byFolder(refs)) await inFolder(c, folder, () => c.messageFlagsAdd(uids, ['\\Seen'], { uid: true }))
}

/** Vers la corbeille de la boîte : jamais de suppression définitive. */
export async function trash(c: ImapFlow, refs: MailRef[]) {
  const bin = await special(c, '\\Trash')
  if (!bin) throw new Error('Corbeille introuvable dans la boîte mail')
  for (const [folder, uids] of byFolder(refs))
    await inFolder(c, folder, async () => {
      if (!(await c.messageMove(uids, bin, { uid: true }))) throw new Error('Le serveur mail a refusé le déplacement')
    })
}

export interface Pdf { name: string; data: Buffer }
async function pdfsOf(c: ImapFlow, uid: number): Promise<Pdf[]> {
  const p = await parse(c, uid)
  return p.attachments
    .filter((a) => isPdf(a.mimeType, a.filename ?? ''))
    .map((a) => ({ name: a.filename || 'document.pdf', data: Buffer.from(a.content as ArrayBuffer) }))
    .filter((a) => a.data.subarray(0, 1024).includes('%PDF-')) // un vrai PDF, pas un fichier renommé
}

type OnPdfs = (to: string[], from: string, pdfs: Pdf[]) => void

export async function collectPdfs(c: ImapFlow, refs: MailRef[], on: OnPdfs) {
  for (const [folder, uids] of byFolder(refs))
    await inFolder(c, folder, async () => {
      for (const m of await c.fetchAll(uids, FIELDS, { uid: true })) {
        const s = summary(folder, false, m)
        if (s.pdf) on(s.to, s.from, await pdfsOf(c, m.uid))
      }
    })
}

export interface Cursor { uidValidity: string; lastUid: number }
/** PDF des mails arrivés en réception depuis `cur` ; sans repère valable, on part de maintenant. `on` puis `save` après chaque mail. */
export const collectNewPdfs = (c: ImapFlow, cur: Cursor | undefined, on: OnPdfs, save: (cur: Cursor) => void) =>
  inFolder(c, 'INBOX', async () => {
    const box = c.mailbox
    if (!box) return
    const uidValidity = String(box.uidValidity)
    if (!cur || cur.uidValidity !== uidValidity) return save({ uidValidity, lastUid: box.uidNext - 1 })
    if (box.uidNext <= cur.lastUid + 1) return
    const fresh = (await c.fetchAll(`${cur.lastUid + 1}:*`, FIELDS, { uid: true })).filter((m) => m.uid > cur.lastUid).sort((a, b) => a.uid - b.uid)
    for (const m of fresh) {
      const s = summary('INBOX', false, m)
      if (s.pdf) on(s.to, s.from, await pdfsOf(c, m.uid))
      save({ uidValidity, lastUid: m.uid })
    }
  })
