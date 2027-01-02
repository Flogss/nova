import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createCore } from '../../src/main/core'
import { fakeHost } from './fakehost'
import { KEY, fakeResend, mail, withPdf } from './fakeresend'

async function setup(ready = true) {
  const srv = await fakeResend()
  const dir = mkdtempSync(join(tmpdir(), 'feur-resend-'))
  const fake = fakeHost(dir)
  fake.host.resendUrl = srv.url
  const mx = [{ exchange: 'inbound-smtp.eu-west-1.amazonaws.com', priority: 10 }]
  fake.host.resolveMx = async () => mx
  const core = createCore(fake.host)
  if (ready) {
    await core.connectResend('d.example', KEY)
    srv.verify('dom1')
    await core.checkResend('d.example')
    srv.calls.length = 0
  }
  return { srv, dir, mx, core, ...fake, toasts: () => fake.events.flatMap((e) => (e.type === 'toast' ? [e.message] : [])) }
}
const at = (uid: number) => ({ folder: 'INBOX', uid })

it('mise en place : clé vérifiée, domaine créé avec réception et envoi, prêt seulement quand tout est réglé', async () => {
  const { srv, mx, core, toasts } = await setup(false)
  try {
    await expect(core.connectResend('d.example')).rejects.toThrow('Collez votre clé')
    await expect(core.connectResend('d.example', 're_mauvaise')).rejects.toThrow('Clé Resend refusée')
    await expect(core.connectResend('d.example', 're_envoi_seul')).rejects.toThrow('Full access')
    expect((await core.getState()).mailboxes).toEqual([])

    await core.connectResend('d.example', KEY)
    expect(srv.domains[0]).toMatchObject({ name: 'd.example', capabilities: { sending: 'enabled', receiving: 'enabled' } })
    const state = await core.getState()
    expect(state.mailboxes).toEqual([{ user: '*@d.example', domain: 'd.example', autoPdf: false, pending: true, resend: true }])
    expect(JSON.stringify(state)).not.toMatch(/passwordEnc|re_test/)
    await expect(core.listMessages('d.example')).rejects.toThrow('non connectée')

    mx[0] = { exchange: 'mx00.ionos.fr', priority: 10 }
    const s = await core.checkResend('d.example')
    expect([s.ready, s.link, s.oldMx, srv.domains[0].status]).toEqual([false, 'https://domainconnect.example/apply?x=1', ['mx00.ionos.fr'], 'pending'])
    expect(s.records.map((r) => [r.type, r.name, r.value, r.priority])).toEqual([
      ['MX', 'send', 'feedback-smtp.eu-west-1.amazonses.com', 10], ['TXT', 'send', 'v=spf1 include:amazonses.com ~all', undefined],
      ['TXT', 'resend._domainkey', 'p=MIG', undefined], ['MX', '@', 'inbound-smtp.eu-west-1.amazonaws.com', 10],
    ])
    srv.link = false
    expect((await core.checkResend('d.example')).link).toBeUndefined()

    // Resend a tout validé, mais l'ancien serveur mail prendrait encore une partie des mails.
    srv.verify('dom1')
    expect(await core.checkResend('d.example')).toMatchObject({ ready: false, oldMx: ['mx00.ionos.fr'] })
    mx[0] = { exchange: 'Inbound-SMTP.eu-west-1.amazonaws.com', priority: 10 }
    await core.checkMail() // passage automatique : l'onglet n'a pas besoin d'être ouvert
    const done = await core.getState()
    expect([done.mailboxes[0].pending, done.settings.mailDomain]).toEqual([undefined, 'd.example'])
    expect(toasts()).toEqual([expect.stringContaining('d.example est prêt')])

    // Deuxième domaine : même compte, sans redemander la clé ; déjà connu de Resend, sa réception est activée.
    srv.domains.push({ id: 'dom2', name: 'e.example', status: 'verified', capabilities: { sending: 'enabled', receiving: 'disabled' }, records: [] })
    await core.connectResend('e.example')
    expect(srv.domains.map((d) => [d.name, d.capabilities.receiving])).toEqual([['d.example', 'enabled'], ['e.example', 'enabled']])

    // Clé remplacée chez Resend : la nouvelle sert à tout le compte, sans revalider le domaine.
    srv.keys = ['re_nouvelle_cle']
    await expect(core.checkResend('e.example')).rejects.toThrow('Clé Resend refusée')
    await core.connectResend('d.example', 're_nouvelle_cle')
    expect((await core.getState()).mailboxes.find((b) => b.domain === 'd.example')?.pending).toBeUndefined()
    await core.checkResend('e.example')
  } finally {
    await core.shutdown()
    srv.close()
  }
})

it('réception : tout est copié une seule fois, même après une coupure, et reste lisible hors connexion', async () => {
  const { srv, dir, host, core, toasts } = await setup()
  let again: ReturnType<typeof createCore> | undefined
  try {
    srv.box = Array.from({ length: 130 }, (_, i) => mail(130 - i))
    srv.cut = 2 + 2 * 50 // coupure après deux pages et 50 mails
    const part = await core.listMessages('d.example')
    expect([part.error, part.list.length, part.list[0].subject]).toEqual(['Resend injoignable : vérifiez la connexion internet', 50, 'Mail 50'])
    const all = await core.listMessages('d.example')
    expect([all.error, all.list.length, all.list[0].subject, all.list[0].date]).toEqual([undefined, 130, 'Mail 130', '2026-12-01T10:02:10.347Z'])
    expect(readdirSync(join(dir, 'mail'))).toHaveLength(130)
    srv.calls.length = 0
    await Promise.all([core.listMessages('d.example'), core.checkMail()])
    expect(srv.calls).toEqual(['GET /emails/receiving', 'GET /emails/receiving']) // rien de nouveau : une demande par passage

    // Un mail en erreur n'arrête pas les suivants, et il est redemandé ; au-delà du quota, il est montré sans son contenu.
    srv.box.unshift(mail(134, { state: 'sans-original' }), mail(133), mail(132, { state: 'quota', from: 'Quota <q@x.example>' }), mail(131, { state: 'panne' }))
    const odd = await core.listMessages('d.example')
    expect([odd.error, ...odd.list.slice(0, 4).map((m) => m.subject)]).toEqual(['Resend : Something went wrong', 'Mail 134', 'Mail 133', 'Mail 132', 'Mail 130'])
    expect(odd.list[2]).toMatchObject({ from: 'q@x.example', fromName: 'Quota', to: ['arthur@d.example'] })
    await expect(core.readMessage('d.example', odd.list[2])).rejects.toThrow('limite gratuite')
    expect((await core.readMessage('d.example', odd.list[0])).html).toContain('Sans original')
    srv.box.find((m) => m.id === 'm131')!.state = undefined
    srv.box.find((m) => m.id === 'm132')!.state = undefined
    expect((await core.listMessages('d.example')).list).toHaveLength(134)
    expect((await core.readMessage('d.example', odd.list[2])).text).toContain('Bonjour') // relu dès que Resend l'ouvre
    expect(toasts()).toHaveLength(1)

    // Hors connexion, après un redémarrage.
    await core.shutdown()
    srv.close()
    host.resendUrl = 'http://127.0.0.1:9'
    again = createCore(host)
    const off = await again.listMessages('d.example')
    expect([off.error, off.list.length, off.list[0].seen, off.list[1].seen]).toEqual([expect.stringContaining('injoignable'), 134, true, false])
    expect((await again.readMessage('d.example', off.list[1])).text).toContain('Bonjour')
  } finally {
    await (again ?? core).shutdown()
    srv.close()
  }
})

it('mails du domaine : destinataires, lecture, PDF, expéditeur masqué, corbeille', async () => {
  const { srv, dir, core, trashed, toasts } = await setup()
  try {
    const p = await core.createProfile({ name: 'Arthur', cookies: { target: 300, generateOnCreate: false } })
    await core.addMails({ emails: 'arthur', domain: 'd.example', profileId: p.id })
    srv.box = [
      mail(5, { to: ['Equipe: lea@d.example, paul@d.example;'], raw: mail(5, { to: ['Equipe: lea@d.example, paul@d.example;'] }).raw }),
      mail(4, { to: ['autre@ailleurs.example'] }), // autre domaine du même compte
      mail(3, { to: ['liste@x.example'], received_for: ['cache@d.example'] }), // copie cachée
      mail(2, { from: 'Pub <pub@x.example>' }),
      mail(1, { subject: 'Facture', raw: withPdf(['Reply-To: Compta <Compta@X.example>']) }),
    ]
    const { list } = await core.listMessages('d.example')
    expect(list.map((m) => [m.uid, m.to, m.pdf])).toEqual([[5, ['lea@d.example', 'paul@d.example'], false], [3, ['liste@x.example', 'cache@d.example'], false], [2, ['arthur@d.example'], false], [1, ['arthur@d.example'], true]])
    expect((await core.listMessages('d.example', 'Cache@d.example')).list.map((m) => m.uid)).toEqual([3])
    expect(list[3]).toMatchObject({ from: 'shop@x.example', fromName: 'Boutique', seen: false, spam: false })
    const c = await core.readMessage('d.example', at(1))
    expect([c.html?.trim(), c.attachments, c.replyTo]).toEqual(['<basefont rel="dns-prefetch" href="https://x.example"><p>Votre facture</p>', ['facture.pdf'], 'compta@x.example'])
    await core.mailAction('d.example', 'seen', [at(2)])
    await core.hideSender('pub@x.example', true)
    expect((await core.listMessages('d.example')).list.map((m) => [m.uid, m.seen])).toEqual([[5, false], [3, false], [1, true]])
    await expect(core.readMessage('d.example', at(99))).rejects.toThrow('Mail introuvable')

    // PDF : à la demande, puis tout seuls pour les mails suivants.
    expect(await core.mailAction('d.example', 'pdf', [at(1), at(3)])).toBe(1)
    await core.setAutoPdf('d.example', true)
    expect(await core.listDocuments(p.id)).toHaveLength(1)
    srv.box.unshift(mail(7, { from: 'pub@x.example', raw: withPdf().replace('Shop@X', 'pub@x') }), mail(6, { raw: withPdf() }))
    await core.checkMail()
    await core.checkMail()
    expect(await core.listDocuments(p.id)).toHaveLength(2)
    expect(toasts().at(-1)).toBe('1 PDF enregistré depuis d.example')

    // Corbeille du système, et le mail ne revient pas au passage suivant.
    expect(await core.mailAction('d.example', 'trash', [at(1), at(3)])).toBe(2)
    expect(trashed.map((f) => f.replace(join(dir, 'mail'), ''))).toEqual(['/2026-12-01 Facture.eml', '/2026-12-01 Mail 3.eml'])
    srv.calls.length = 0
    expect((await core.listMessages('d.example')).list.map((m) => m.uid)).toEqual([6, 5])
    expect(srv.calls).toEqual(['GET /emails/receiving'])
    await expect(core.readMessage('d.example', at(1))).rejects.toThrow('Mail introuvable')

    // Fichier enlevé à la main : redemandé à Resend.
    rmSync(join(dir, 'mail', '2026-12-01 Mail 5.eml'))
    expect((await core.readMessage('d.example', at(5))).text).toContain('Bonjour')
    expect(existsSync(join(dir, 'mail', '2026-12-01 Mail 5.eml'))).toBe(true)
  } finally {
    await core.shutdown()
    srv.close()
  }
})

it('envoi et réponse : une seule fois, dans la conversation, avec une copie', async () => {
  const { srv, dir, core } = await setup()
  const draft = { id: '5f0c1a52-6f0e-4b52-9d0e-0c2f8f2f7a11', from: 'arthur@d.example', to: ['marie@x.example'], subject: 'Été', text: 'Ça marche.\nÀ demain' }
  try {
    await expect(core.sendMail('d.example', { ...draft, from: 'arthur@ailleurs.example' })).rejects.toThrow('@d.example')
    srv.sendError = { name: 'daily_quota_exceeded', message: 'You have reached your daily email sending quota.' }
    await expect(core.sendMail('d.example', draft)).rejects.toThrow('100 mails par jour')
    expect(srv.sent).toHaveLength(0)
    srv.sendError = undefined
    await core.sendMail('d.example', draft)
    await core.sendMail('d.example', draft) // réponse perdue en route, l'utilisateur réessaie
    expect(srv.sent.map((x) => x.body)).toEqual([{ from: draft.from, to: draft.to, subject: 'Été', text: draft.text }])
    const { list } = await core.listMessages('d.example')
    expect(list).toEqual([{ folder: 'INBOX', uid: 1, from: draft.from, to: draft.to, subject: 'Été', date: list[0].date, seen: true, spam: false, pdf: false, sent: true }])
    expect((await core.readMessage('d.example', at(1))).text?.trim()).toBe(draft.text)
    expect(readFileSync(join(dir, 'mail', `${list[0].date.slice(0, 10)} Été.eml`), 'utf8')).toContain('Subject: Été\r\n')
    expect([(await core.listMessages('d.example', 'arthur@d.example')).list.length, (await core.listMessages('d.example', 'lea@d.example')).list.length]).toEqual([1, 0])

    // Réponse : rattachée au mail d'origine ; un autre texte est un autre mail.
    srv.box = [mail(1, { raw: withPdf(['References: <a@x.example>', ' <b@x.example>']) })]
    await core.listMessages('d.example')
    await core.sendMail('d.example', { ...draft, text: 'Merci', reply: at(2) })
    expect(srv.sent[1].body.headers).toEqual({ 'In-Reply-To': '<f1@x.example>', References: '<a@x.example> <b@x.example> <f1@x.example>' })

    // Déconnexion : les mails copiés sont gardés, et reviennent avec le domaine.
    await core.disconnectMailbox('d.example')
    await expect(core.listMessages('d.example')).rejects.toThrow('non connectée')
    await core.connectResend('d.example', KEY)
    await core.checkResend('d.example')
    expect((await core.listMessages('d.example')).list).toHaveLength(3)
  } finally {
    await core.shutdown()
    srv.close()
  }
})
