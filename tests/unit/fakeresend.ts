import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

export const KEY = 're_test_bonne_cle'
const PDF = Buffer.from('%PDF-1.4 test').toString('base64')
export interface Mail { id: string; from: string; to: string[]; subject: string; created_at: string; received_for?: string[]; raw?: string; state?: 'quota' | 'panne' | 'sans-original' }
export const mail = (n: number, over: Partial<Mail> = {}): Mail => {
  const m = { id: `m${n}`, from: 'Boutique <shop@x.example>', to: ['arthur@d.example'], subject: `Mail ${n}`, created_at: `2026-12-01 10:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.347412+00`, ...over }
  return { raw: [`From: ${m.from}`, `To: ${m.to.join(', ')}`, `Subject: ${m.subject}`, `Message-ID: <${m.id}@x.example>`, 'MIME-Version: 1.0', 'Content-Type: text/plain', '', 'Bonjour', ''].join('\r\n'), ...m }
}
export const withPdf = (head: string[] = []) =>
  ['From: "Boutique" <Shop@X.example>', 'To: arthur@d.example', 'Subject: Facture', 'Message-ID: <f1@x.example>', ...head, 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=B', '', '--B', 'Content-Type: text/html', '', '<LINK rel="dns-prefetch" href="https://x.example"><p>Votre facture</p>',
    '--B', 'Content-Type: application/pdf; name="facture.pdf"', 'Content-Disposition: attachment; filename="facture.pdf"', 'Content-Transfer-Encoding: base64', '', PDF, '--B--', ''].join('\r\n')

/** Juste assez de l'API Resend, avec ses réponses et ses erreurs telles que la documentation les donne. */
export function fakeResend() {
  const s = {
    url: '', keys: [KEY], calls: [] as string[], cut: -1, link: true, sendError: undefined as { name: string; message: string } | undefined,
    domains: [] as { id: string; name: string; status: string; capabilities: Record<string, string>; records: Record<string, unknown>[] }[],
    box: [] as Mail[], // du plus récent au plus ancien, comme l'API
    sent: [] as { once: string; body: Record<string, unknown>; id: string }[],
    close: () => srv.close(),
  }
  const records = (status: string) => [
    { record: 'SPF', name: 'send', type: 'MX', ttl: 'Auto', status, value: 'feedback-smtp.eu-west-1.amazonses.com', priority: 10 },
    { record: 'SPF', name: 'send', type: 'TXT', ttl: 'Auto', status, value: '"v=spf1 include:amazonses.com ~all"' },
    { record: 'DKIM', name: 'resend._domainkey', type: 'TXT', ttl: 'Auto', status, value: 'p=MIG' },
    { record: 'Receiving', name: 'd.example', type: 'MX', ttl: 'Auto', status, value: 'inbound-smtp.eu-west-1.amazonaws.com', priority: 10 },
    { record: 'Tracking', name: 'links.d.example', type: 'CNAME', ttl: 'Auto', status, value: 'links1.resend-dns.com' },
  ]
  const srv = createServer((req, res) => {
    let text = ''
    req.on('data', (d) => (text += d)).on('end', () => {
      const { pathname, searchParams } = new URL(req.url!, 'http://x')
      const json = (code: number, data: object) => res.writeHead(code, { 'content-type': 'application/json', ...(code === 429 && { 'retry-after': '0' }) }).end(JSON.stringify(data))
      const no = (code: number, name: string, message: string) => json(code, { statusCode: code, name, message })
      const call = `${req.method} ${pathname}`
      s.calls.push(call)
      if (s.cut >= 0 && s.cut-- === 0) return req.socket.destroy()
      if (pathname.startsWith('/raw/')) return res.writeHead(200).end(s.box.find((m) => pathname.endsWith(`/${m.id}`))!.raw)
      if (!req.headers['user-agent'] || /feur|nova/i.test(req.headers['user-agent'])) return no(403, 'forbidden', 'error code: 1010')
      const key = req.headers.authorization?.slice(7) ?? ''
      if (key === 're_envoi_seul') return no(401, 'restricted_api_key', 'This API key is restricted to only send emails')
      if (!s.keys.includes(key)) return no(400, 'validation_error', 'API key is invalid')
      const body = text ? JSON.parse(text) : {}
      const d = s.domains.find((x) => pathname.startsWith(`/domains/${x.id}`))
      if (call === 'GET /domains') return json(200, { object: 'list', has_more: false, data: s.domains })
      if (call === 'POST /domains') {
        s.domains.push({ id: `dom${s.domains.length + 1}`, name: body.name, status: 'not_started', capabilities: body.capabilities, records: records('not_started') })
        return json(201, s.domains.at(-1)!)
      }
      if (d && pathname.endsWith('/verify')) {
        d.status = 'pending'
        return json(200, { object: 'domain', id: d.id })
      }
      if (d && pathname.endsWith('/connect-link')) return json(200, s.link ? { supported: true, dns_provider: 'IONOS', links: [{ purpose: 'mail', url: 'https://domainconnect.example/apply?x=1' }] } : { supported: false })
      if (d && req.method === 'PATCH') {
        d.capabilities = body.capabilities
        return json(200, { id: d.id })
      }
      if (d) return json(200, d)
      if (call === 'GET /emails/receiving') {
        const from = s.box.findIndex((m) => m.id === searchParams.get('after')) + 1
        const data = s.box.slice(from, from + 100).map(({ raw, state, ...m }) => ({ ...m, bcc: null, cc: null, reply_to: null, attachments: [] }))
        return json(200, { object: 'list', has_more: from + 100 < s.box.length, data })
      }
      const m = s.box.find((x) => pathname === `/emails/receiving/${x.id}`)
      if (m?.state === 'quota') return no(403, 'email_above_quota', 'This email was received above your quota')
      if (m?.state === 'panne') return no(500, 'internal_server_error', 'Something went wrong')
      if (m) return json(200, { ...m, html: '<p>Sans original</p>', text: null, headers: {}, raw: m.state === 'sans-original' ? null : { download_url: `${s.url}/raw/${m.id}`, expires_at: '2027-01-01' } })
      if (call === 'POST /emails') {
        if (s.sendError) return no(429, s.sendError.name, s.sendError.message)
        const once = String(req.headers['idempotency-key'])
        const old = s.sent.find((x) => x.once === once)
        if (!old) s.sent.push({ once, body, id: `sent${s.sent.length + 1}` })
        return json(200, { id: (old ?? s.sent.at(-1)!).id })
      }
      no(404, 'not_found', `Route inconnue ${call}`)
    })
  })
  const verify = (id: string, status = 'verified') => {
    const d = s.domains.find((x) => x.id === id)!
    d.status = status
    d.records = records(status)
  }
  return new Promise<typeof s & { verify: typeof verify }>((ok) =>
    srv.listen(0, '127.0.0.1', () => {
      s.url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
      ok(Object.assign(s, { verify }))
    }),
  )
}
