import { setTimeout as sleep } from 'node:timers/promises'
import { fetch } from 'undici'
import { z } from 'zod'
import { isRefusal } from '../../shared/derive'
import type { DomainSetup } from '../../shared/types'
import { toEml } from './mime'

/** Compte Resend : reçoit et envoie pour les domaines de l'utilisateur. `url` : serveur de remplacement (tests). */
export interface Account { key: string; url?: string }

class ResendError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
  }
}

/** Erreurs attendues, cherchées dans « code + message » ; les autres gardent le texte de Resend. */
const FRENCH: [RegExp, string][] = [
  [/only send emails/i, 'Clé Resend refusée : elle sert seulement à envoyer. Créez-en une avec la permission « Full access »'],
  [/suspended/i, 'Clé Resend refusée : elle est suspendue, ouvrez Resend pour voir pourquoi'],
  [/api.key/i, 'Clé Resend refusée : copiez-la de nouveau, ou créez-en une autre'],
  [/daily_quota/, 'Limite gratuite atteinte (100 mails par jour, reçus et envoyés). Elle repart à zéro dans la nuit'],
  [/monthly_quota/, 'Limite gratuite atteinte (3 000 mails par mois, reçus et envoyés)'],
  [/above_quota/, 'Mail reçu au-delà de la limite gratuite : Resend garde son contenu fermé'],
  [/registered already|another team/i, 'Ce domaine appartient déjà à un autre compte Resend : créez la clé dans ce compte'],
  [/domain is not verified/i, "Resend n'a pas encore validé le domaine : réessayez dans quelques minutes"],
]

async function call(acc: Account, method: string, path: string, body?: object, headers: Record<string, string> = {}): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    const r = await fetch((acc.url ?? 'https://api.resend.com') + path, {
      method,
      // User-Agent exigé par Resend ; neutre exprès.
      headers: { authorization: `Bearer ${acc.key}`, 'user-agent': 'mail-client/1.0', ...(body && { 'content-type': 'application/json' }), ...headers },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new Error('Resend injoignable : vérifiez la connexion internet')
    })
    const data = (await r.json().catch(() => ({}))) as { name?: string; message?: string }
    if (r.ok) return data
    if (data.name === 'rate_limit_exceeded' && tries < 4) {
      await sleep(1000 * Math.min(10, Number(r.headers.get('retry-after')) || 1))
      continue
    }
    const text = `${data.name} ${data.message}`
    throw new ResendError(FRENCH.find(([re]) => re.test(text))?.[1] ?? `Resend : ${data.message ?? `erreur ${r.status}`}`, data.name ?? '')
  }
}

/** Ce qui vient de Resend finit dans la base : une forme inattendue s'arrête ici. */
function check<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data)
  if (!r.success) throw new Error('Réponse inattendue de Resend : réessayez plus tard')
  return r.data
}
const Id = z.string().regex(/^[\w-]{1,64}$/)
const Created = z.object({ id: Id })

// ---------- Domaine ----------

const Domains = z.object({ data: z.array(Created.extend({ name: z.string(), capabilities: z.object({ sending: z.string(), receiving: z.string() }).partial().nullish() })) })
const Domain = z.object({
  status: z.string(),
  records: z.array(z.object({ record: z.string(), type: z.string(), name: z.string(), value: z.string(), status: z.string(), priority: z.number().nullish() })),
})
const Link = z.object({ links: z.array(z.object({ purpose: z.string(), url: z.url({ protocol: /^https$/ }) })).optional() })

/** Retrouve le domaine dans le compte, ou l'ajoute, avec réception et envoi ; renvoie son identifiant. */
export async function registerDomain(acc: Account, name: string): Promise<string> {
  const capabilities = { sending: 'enabled', receiving: 'enabled' }
  const old = check(Domains, await call(acc, 'GET', '/domains?limit=100')).data.find((d) => d.name.toLowerCase() === name)
  if (!old) return check(Created, await call(acc, 'POST', '/domains', { name, region: 'eu-west-1', capabilities })).id
  if (old.capabilities?.sending !== 'enabled' || old.capabilities.receiving !== 'enabled') await call(acc, 'PATCH', `/domains/${old.id}`, { capabilities })
  return old.id
}

/** Où en est la validation, et ce qu'il reste à régler chez l'hébergeur du domaine. `verify` : demander une vérification tout de suite. */
export async function domainSetup(acc: Account, id: string, domain: string, verify = false): Promise<Omit<DomainSetup, 'oldMx'>> {
  const d = check(Domain, await call(acc, 'GET', `/domains/${id}`))
  const ok = (kind: string) => d.records.some((r) => r.record.startsWith(kind) && r.status === 'verified')
  const ready = ok('Receiving') && (d.status === 'verified' || (ok('DKIM') && ok('SPF')))
  const records = d.records
    .filter((r) => !r.record.startsWith('Tracking'))
    .map((r) => ({
      type: r.type, ok: r.status === 'verified', priority: r.priority ?? undefined,
      name: r.name.replace(/\.$/, '').replace(new RegExp(`(^|\\.)${domain.replaceAll('.', '\\.')}$`, 'i'), '') || '@',
      value: r.value.replace(/^"|"$/g, ''),
    }))
  if (ready) return { ready, records }
  if (verify || !['pending', 'partially_verified'].includes(d.status)) await call(acc, 'POST', `/domains/${id}/verify`)
  // Réglage en un clic chez l'hébergeur, quand il le permet ; sinon les lignes sont à recopier.
  const link = await call(acc, 'GET', `/domains/${id}/connect-link`).then((x) => check(Link, x).links?.find((l) => l.purpose === 'mail')?.url, () => undefined)
  return { ready, records, link }
}

// ---------- Réception ----------

const list = z.array(z.string()).nullish()
const Received = Created.extend({ created_at: z.string(), from: z.string().nullish(), to: list, cc: list, bcc: list, received_for: list, subject: z.string().nullish() })
const Page = z.object({ has_more: z.boolean().optional(), data: z.array(Received) })
const Full = Received.extend({ html: z.string().nullish(), text: z.string().nullish(), raw: z.object({ download_url: z.string() }).nullish() })

export interface Incoming { id: string; date: string; from: string; to: string[]; subject: string; eml?: Buffer }

const envelope = (m: z.infer<typeof Received>): Incoming => {
  const at = new Date(m.created_at)
  return {
    id: m.id, from: m.from ?? '', subject: m.subject ?? '',
    to: [...(m.to ?? []), ...(m.cc ?? []), ...(m.bcc ?? []), ...(m.received_for ?? [])],
    date: (Number.isNaN(at.getTime()) ? new Date() : at).toISOString(),
  }
}

/** Original (.eml) d'un mail reçu. */
export async function download(acc: Account, id: string): Promise<Buffer> {
  const m = check(Full, await call(acc, 'GET', `/emails/receiving/${id}`))
  // shortcut: sans original (rare), les pièces jointes ne sont pas copiées ; à lire une par une si ça arrive.
  if (!m.raw) return toEml({ ...envelope(m), body: m.html ?? m.text ?? '', html: !!m.html })
  const r = await fetch(m.raw.download_url, { signal: AbortSignal.timeout(120_000) })
  if (!r.ok) throw new ResendError(`Resend : mail non téléchargé (erreur ${r.status})`, '')
  return Buffer.from(await r.arrayBuffer())
}

/**
 * Mails reçus absents de `known`, du plus ancien au plus récent : une coupure en route ne laisse pas de trou.
 * Sans `eml` : reçu au-delà de la limite gratuite. shortcut: un mail après l'autre, à grouper si un premier chargement devient long.
 */
export async function* incoming(acc: Account, known: Set<string>): AsyncGenerator<Incoming> {
  const fresh: z.infer<typeof Received>[] = []
  for (let after = '', more = true; more; ) {
    const page = check(Page, await call(acc, 'GET', `/emails/receiving?limit=100${after && `&after=${after}`}`))
    const unknown = page.data.filter((m) => !known.has(m.id))
    fresh.push(...unknown)
    more = !!page.has_more && page.data.length > 0 && unknown.length === page.data.length
    after = page.data.at(-1)?.id ?? ''
  }
  let failed: unknown
  for (const m of fresh.reverse()) {
    let eml: Buffer | undefined
    try {
      eml = await download(acc, m.id)
    } catch (e) {
      if (!(e instanceof ResendError) || isRefusal(e.message)) throw e
      // Un mail en erreur ne bloque pas les suivants ; resté inconnu, il est redemandé au prochain passage.
      if (e.code !== 'email_above_quota') {
        failed = e
        continue
      }
    }
    yield { ...envelope(m), eml }
  }
  if (failed) throw failed
}

// ---------- Envoi ----------

/** `once` : même valeur pour un nouvel essai, Resend n'envoie alors qu'une fois. */
export const send = async (acc: Account, mail: { from: string; to: string[]; subject: string; text: string; headers?: Record<string, string> }, once: string): Promise<string> =>
  check(Created, await call(acc, 'POST', '/emails', mail, { 'idempotency-key': once })).id
