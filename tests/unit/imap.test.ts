import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createCore } from '../../src/main/core'
import { fakeHost } from './fakehost'

interface Msg { uid: number; from: string; to: string; subject: string; pdf?: boolean; seen?: boolean }
const PDF = Buffer.from('%PDF-1.4 test').toString('base64')
const raw = (m: Msg) =>
  [`From: <${m.from}>`, `To: <${m.to}>`, `Subject: ${m.subject}`, 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=B', '', '--B', 'Content-Type: text/html', '', '<LINK rel="dns-prefetch" href="https://x.example"><p>Bonjour</p>',
    ...(m.pdf ? ['--B', 'Content-Type: application/pdf; name="../facture.pdf"', 'Content-Disposition: attachment; filename="../facture.pdf"', 'Content-Transfer-Encoding: base64', '', PDF] : []), '--B--', ''].join('\r\n')
const addr = (a: string) => `((NIL NIL "${a.split('@')[0]}" "${a.split('@')[1]}"))`

/** Juste assez d'IMAP pour imapflow : une boîte INBOX et une corbeille. `passwords` : ceux qui sont acceptés. */
function fakeImap(box: Msg[], bin: Msg[], passwords = ['bon-mdp']) {
  let logins = 0
  const range = (set: string) => {
    const max = Math.max(0, ...box.map((m) => m.uid))
    return (u: number) => set.split(',').some((p) => {
      const [a, b = a] = p.split(':').map((x) => (x === '*' ? max : Number(x)))
      return u >= Math.min(a, b) && u <= Math.max(a, b)
    })
  }
  function onLine(s: Socket, line: string) {
    const [tag, ...rest] = line.split(' ')
    const cmd = rest.join(' ')
    const say = (x: string) => s.write(`${x}\r\n`)
    const ok = () => say(`${tag} OK fait`)
    if (/^LOGIN/i.test(cmd)) logins++
    if (/^CAPABILITY/i.test(cmd)) say('* CAPABILITY IMAP4rev1 MOVE UIDPLUS')
    else if (/^LOGIN/i.test(cmd) && !passwords.some((p) => cmd.includes(p))) return say(`${tag} NO [AUTHENTICATIONFAILED] refus`)
    else if (/^LIST|^XLIST|^LSUB/i.test(cmd)) say('* LIST (\\HasNoChildren) "/" INBOX\r\n* LIST (\\HasNoChildren \\Trash) "/" Corbeille')
    else if (/^SELECT|^EXAMINE/i.test(cmd)) say(`* ${box.length} EXISTS\r\n* FLAGS (\\Seen)\r\n* OK [UIDVALIDITY 7] ok\r\n* OK [UIDNEXT ${Math.max(0, ...[...box, ...bin].map((m) => m.uid)) + 1}] ok`)
    else if (/^UID SEARCH/i.test(cmd)) {
      const to = /TO "?([^ ")]+)/i.exec(cmd)?.[1]
      say(`* SEARCH ${box.filter((m) => !to || m.to.includes(to)).map((m) => m.uid).join(' ')}`)
    } else if (/^UID FETCH/i.test(cmd)) {
      const hit = range(cmd.split(' ')[2])
      box.forEach((m, i) => {
        if (!hit(m.uid)) return
        const body = raw(m)
        if (/BODY(\.PEEK)?\[\]/i.test(cmd)) return say(`* ${i + 1} FETCH (UID ${m.uid} BODY[] {${Buffer.byteLength(body)}}\r\n${body})`)
        const html = '("TEXT" "HTML" NIL NIL NIL "7BIT" 10 1 NIL NIL NIL)'
        const pdf = m.pdf ? '("APPLICATION" "PDF" ("NAME" "facture.pdf") NIL NIL "BASE64" 20 NIL ("ATTACHMENT" ("FILENAME" "facture.pdf")) NIL)' : ''
        say(`* ${i + 1} FETCH (UID ${m.uid} FLAGS (${m.seen ? '\\Seen' : ''}) INTERNALDATE "0${1 + (m.uid % 9)}-Dec-2026 10:00:00 +0000" ENVELOPE (NIL "${m.subject}" ${addr(m.from)} NIL NIL ${addr(m.to)} NIL NIL NIL NIL) BODYSTRUCTURE (${html}${pdf} "MIXED" ("BOUNDARY" "B") NIL NIL))`)
      })
    } else if (/^UID STORE/i.test(cmd)) box.filter((m) => range(cmd.split(' ')[2])(m.uid)).forEach((m) => (m.seen = true))
    else if (/^UID MOVE/i.test(cmd)) {
      const hit = range(cmd.split(' ')[2])
      const moved = box.filter((m) => hit(m.uid))
      bin.push(...moved)
      box.splice(0, box.length, ...box.filter((m) => !hit(m.uid)))
    } else if (/^LOGOUT/i.test(cmd)) {
      say('* BYE')
      ok()
      return s.end()
    }
    ok()
  }
  const srv = createServer((s) => {
    s.on('error', () => {})
    s.write('* OK [CAPABILITY IMAP4rev1 MOVE UIDPLUS] pret\r\n')
    let buf = ''
    s.on('data', (d) => {
      buf += d.toString()
      for (let i = buf.indexOf('\r\n'); i >= 0; i = buf.indexOf('\r\n')) {
        onLine(s, buf.slice(0, i))
        buf = buf.slice(i + 2)
      }
    })
  })
  return new Promise<{ port: number; close: () => void; logins: () => number }>((ok) => srv.listen(0, '127.0.0.1', () => ok({ port: (srv.address() as AddressInfo).port, close: () => srv.close(), logins: () => logins })))
}

it('boîte du domaine : lecture par adresse, actions groupées, expéditeur masqué, PDF automatiques', async () => {
  const box: Msg[] = [
    { uid: 1, from: 'shop@x.example', to: 'arthur.dupont@d.example', subject: 'Un', pdf: true },
    { uid: 2, from: 'pub@x.example', to: 'dupont@d.example', subject: 'Deux' },
    { uid: 3, from: 'shop@x.example', to: 'dupont@d.example', subject: 'Trois', pdf: true },
  ]
  const bin: Msg[] = []
  const srv = await fakeImap(box, bin)
  const dir = mkdtempSync(join(tmpdir(), 'feur-imap-'))
  const { host } = fakeHost(dir)
  host.imapServer = { host: '127.0.0.1', port: srv.port, secure: false }
  const core = createCore(host)
  try {
    await expect(core.connectMailbox({ user: '*@d.example', password: 'mauvais' })).rejects.toThrow('mot de passe incorrect')
    expect((await core.getState()).mailboxes).toEqual([])
    await core.connectMailbox({ user: '*@d.example', password: 'bon-mdp' })
    expect(JSON.stringify(await core.getState())).not.toContain('passwordEnc')

    expect((await core.listMessages('d.example')).map((m) => m.uid).sort()).toEqual([1, 2, 3])
    // « dupont » ne ramène pas les mails d'« arthur.dupont ».
    const mine = await core.listMessages('d.example', 'dupont@d.example')
    expect(mine.map((m) => [m.uid, m.pdf, m.from]).sort()).toEqual([[2, false, 'pub@x.example'], [3, true, 'shop@x.example']])
    const c = await core.readMessage('d.example', { folder: 'INBOX', uid: 3 })
    expect([c.html?.trim(), c.attachments.length, box[2].seen]).toEqual(['<basefont rel="dns-prefetch" href="https://x.example"><p>Bonjour</p>', 1, true]) // <link> neutralisé

    await core.hideSender('pub@x.example', true)
    expect((await core.listMessages('d.example')).map((m) => m.uid).sort()).toEqual([1, 3])

    // Avec profil : ses documents ; sans profil : mail-pdf/<adresse>. Jamais hors du dossier.
    const p = await core.createProfile({ name: 'Arthur', cookies: { target: 300, generateOnCreate: false } })
    await core.addMails({ emails: 'arthur.dupont', domain: 'd.example', profileId: p.id })
    expect(await core.mailAction('d.example', 'pdf', [1, 2, 3].map((uid) => ({ folder: 'INBOX', uid })))).toBe(2)
    expect(await core.listDocuments(p.id)).toHaveLength(1)
    const files = readdirSync(join(dir, 'mail-pdf', 'dupont@d.example'))
    expect(files).toHaveLength(1)
    expect(readFileSync(join(dir, 'mail-pdf', 'dupont@d.example', files[0]), 'utf8')).toBe('%PDF-1.4 test')
    expect(existsSync(join(dir, 'mail-pdf', 'facture.pdf'))).toBe(false)

    // Automatique : seulement les mails arrivés après l'activation, une seule fois, sauf expéditeur masqué.
    await core.setAutoPdf('d.example', true)
    await core.checkNewPdfs()
    expect(await core.listDocuments(p.id)).toHaveLength(1)
    box.push({ uid: 4, from: 'shop@x.example', to: 'arthur.dupont@d.example', subject: 'Quatre', pdf: true }, { uid: 5, from: 'pub@x.example', to: 'arthur.dupont@d.example', subject: 'Cinq', pdf: true })
    await core.checkNewPdfs()
    await core.checkNewPdfs()
    expect(await core.listDocuments(p.id)).toHaveLength(2)

    expect(await core.mailAction('d.example', 'trash', [1, 4].map((uid) => ({ folder: 'INBOX', uid })))).toBe(2)
    expect([box.map((m) => m.uid), bin.map((m) => m.uid)]).toEqual([[2, 3, 5], [1, 4]])
    await core.disconnectMailbox('d.example')
    await expect(core.listMessages('d.example')).rejects.toThrow('non connectée')
  } finally {
    await core.shutdown()
    srv.close()
  }
})

it("mot de passe créé par l'app : enregistré avant la copie, jamais montré, gardé jusqu'à la connexion", async () => {
  const passwords: string[] = []
  const srv = await fakeImap([], [], passwords)
  const dir = mkdtempSync(join(tmpdir(), 'feur-mdp-'))
  const { host, copied, opened } = fakeHost(dir)
  host.imapServer = { host: '127.0.0.1', port: srv.port, secure: false }
  const user = '*@d.example'
  let core = createCore(host)
  try {
    await expect(core.connectMailbox({ user })).rejects.toThrow("Copiez d'abord")
    await core.copyMailboxPassword('d.example')
    expect(copied[0]).toMatch(/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[-_!])[\w!-]{20}$/)
    const state = await core.getState()
    expect(state.mailboxes).toEqual([{ user, domain: 'd.example', autoPdf: false, pending: true }])
    expect(JSON.stringify(state)).not.toContain(copied[0])
    // Déjà sur le disque, chiffré, au moment de la copie.
    const saved = JSON.parse(readFileSync(join(dir, 'data', 'db.json'), 'utf8')).mailboxes[0]
    expect([saved.pending, host.unseal(saved.passwordEnc)]).toEqual([true, copied[0]])

    // Boîte pas encore créée : refus, mais le mot de passe reste le même, même après un redémarrage.
    await expect(core.connectMailbox({ user })).rejects.toThrow('mot de passe incorrect')
    await expect(core.listMessages('d.example')).rejects.toThrow('non connectée')
    await core.shutdown()
    core = createCore(host)
    await core.copyMailboxPassword('d.example')
    expect(copied[1]).toBe(copied[0])

    passwords.push(copied[0]) // l'utilisateur crée la boîte chez IONOS
    await core.connectMailbox({ user })
    const after = await core.getState()
    expect([after.mailboxes[0].pending, after.settings.mailDomain]).toEqual([undefined, 'd.example'])
    expect(await core.listMessages('d.example')).toEqual([])
    await core.copyMailboxPassword('d.example') // encore copiable, pour le webmail
    expect(copied[2]).toBe(copied[0])
    await core.openWebmail('d.example')
    expect(opened).toEqual(['mail:d.example:https://mail.ionos.fr/'])

    // Adresse reliée à un profil puis déliée.
    const p = await core.createProfile({ name: 'Arthur', cookies: { target: 300, generateOnCreate: false } })
    await core.addMails({ emails: 'arthur', domain: 'd.example' })
    const { id } = (await core.getState()).mails[0]
    await core.updateMail(id, { profileId: p.id, note: 'Boutique' })
    expect((await core.getState()).mails[0]).toMatchObject({ profileId: p.id, note: 'Boutique' })
    await expect(core.updateMail(id, { profileId: 'inconnu' })).rejects.toThrow('Profil introuvable')
    await core.updateMail(id, { profileId: null })
    expect((await core.getState()).mails[0]).toMatchObject({ note: 'Boutique' })
    expect((await core.getState()).mails[0].profileId).toBeUndefined()
  } finally {
    await core.shutdown()
    srv.close()
  }
})

it('mot de passe refusé : les PDF automatiques n\'insistent pas, et reprennent quand la connexion remarche', async () => {
  const passwords = ['bon-mdp']
  const srv = await fakeImap([], [], passwords)
  const { host } = fakeHost(mkdtempSync(join(tmpdir(), 'feur-refus-')))
  host.imapServer = { host: '127.0.0.1', port: srv.port, secure: false }
  const core = createCore(host)
  try {
    await core.connectMailbox({ user: '*@d.example', password: 'bon-mdp' })
    await core.setAutoPdf('d.example', true)
    passwords[0] = 'changé chez IONOS'
    const before = srv.logins()
    await core.checkNewPdfs()
    await core.checkNewPdfs()
    expect(srv.logins() - before).toBe(1)
    passwords[0] = 'bon-mdp'
    await core.listMessages('d.example')
    await core.checkNewPdfs()
    expect(srv.logins() - before).toBe(3)
  } finally {
    await core.shutdown()
    srv.close()
  }
})
