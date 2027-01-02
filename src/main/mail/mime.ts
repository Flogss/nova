import type { Email } from 'postal-mime'
import type { MailContent } from '../../shared/types'

export interface Pdf { name: string; data: Buffer }
export const isPdf = (type = '', name = '') => type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(name)

export const pdfsIn = (p: Email): Pdf[] =>
  p.attachments
    .filter((a) => isPdf(a.mimeType, a.filename ?? ''))
    .map((a) => ({ name: a.filename || 'document.pdf', data: Buffer.from(a.content as ArrayBuffer) }))
    .filter((a) => a.data.subarray(0, 1024).includes('%PDF-')) // un vrai PDF, pas un fichier renommé

export const contentOf = (p: Email): MailContent => ({
  // <link rel="dns-prefetch"> échappe à la CSP et trahirait l'ouverture du mail : remplacé par une balise sans effet, lue pareil par le navigateur.
  html: p.html?.replace(/<link\b/gi, '<basefont'),
  text: p.text,
  attachments: p.attachments.flatMap((a) => (a.filename ? [a.filename] : [])),
  replyTo: p.replyTo?.[0]?.address?.toLowerCase(),
})

/** Mail simple au format .eml : copie des mails envoyés, ou d'un mail dont Resend ne donne pas l'original. */
export const toEml = (m: { from: string; to: string[]; subject: string; date: string; body: string; html?: boolean }) =>
  Buffer.from(
    [
      `From: ${m.from}`, `To: ${m.to.join(', ')}`, `Subject: ${m.subject}`, `Date: ${new Date(m.date).toUTCString()}`, 'MIME-Version: 1.0',
      `Content-Type: text/${m.html ? 'html' : 'plain'}; charset=utf-8`, 'Content-Transfer-Encoding: 8bit', '', m.body,
    ].join('\r\n'),
  )
