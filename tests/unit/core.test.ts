import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createCore, type Host } from '../../src/main/core'
import type { AppEvent } from '../../src/shared/types'

// Hôte factice : pas d'Electron, « chiffrement » réversible visible pour vérifier qu'il ne fuit pas.
function fakeHost(dataDir: string) {
  const events: AppEvent[] = []
  const picked: string[] = []
  const trashed: string[] = []
  const host: Host = {
    dataDir, version: '0.0.0-test',
    seal: (s) => `x:${Buffer.from(s).toString('hex')}`,
    unseal: (s) => (s ? Buffer.from(s.slice(2), 'hex').toString() : undefined),
    display: () => ({ screen: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 } }),
    pushState: () => {}, pushEvent: (e) => events.push(e), showToast: () => {}, closeToast: () => {},
    saveFile: async () => undefined, openFile: async () => undefined, chooseChrome: async () => undefined,
    openPath: () => {}, openUrl: () => {}, popupMenu: () => {},
    openFiles: async () => picked.splice(0), trashItem: async (p) => { trashed.push(p) },
  }
  return { host, events, picked, trashed }
}
const proxyInput = { protocol: 'http' as const, host: '203.0.113.9', port: 8080, username: 'u', password: 'motdepasse-secret', type: 'residential' as const, mode: 'static' as const }
const cookies = { target: 100, generateOnCreate: false }

describe('cœur', () => {
  it('mot de passe jamais exposé, proxy exclusif, persistance', async () => {
    const { host } = fakeHost(mkdtempSync(join(tmpdir(), 'feur-core-')))
    const core = createCore(host)
    let id = ''
    try {
      const px = await core.addProxy(proxyInput)
      expect(px).not.toHaveProperty('passwordEnc')
      expect(px.hasPassword).toBe(true)
      const a = await core.createProfile({ name: 'Boutique', proxyId: px.id, cookies })
      id = a.id
      await expect(core.createProfile({ name: 'Autre', proxyId: px.id, cookies })).rejects.toThrow('déjà attribué')
      const s = JSON.stringify(await core.getState())
      expect(s).not.toContain('motdepasse-secret')
      expect(s).not.toContain(Buffer.from('motdepasse-secret').toString('hex'))
      expect((await core.getState()).proxies[0].assignedProfileId).toBe(a.id)
      await core.updateProfile(a.id, { name: 'Boutique 2' })
      await core.updateProxy(px.id, { ...proxyInput, password: undefined, label: 'Paris' })
      expect((await core.getState()).proxies[0].hasPassword).toBe(true)
    } finally {
      await core.shutdown()
    }
    const again = createCore(host)
    try {
      const s = await again.getState()
      expect(s.profiles.map((p) => [p.id, p.name])).toEqual([[id, 'Boutique 2']])
      expect(s.proxies[0].label).toBe('Paris')
    } finally {
      await again.shutdown()
    }
  })

  it('import de proxys, suppression, groupes', async () => {
    const { host } = fakeHost(mkdtempSync(join(tmpdir(), 'feur-core-')))
    const core = createCore(host)
    try {
      const r = await core.importProxies('203.0.113.1:8000\nnimporte quoi\nsocks5://u:p@203.0.113.2:1080', { protocol: 'http', type: 'residential', mode: 'static' })
      expect(r.added).toBe(2)
      expect(r.errors.map((e) => e.line)).toEqual([2])
      const p = await core.createProfile({ name: 'P', proxyId: r.ids[0], cookies })
      const g = await core.createGroup('Clients')
      await core.updateProfile(p.id, { groupId: g.id })
      await core.deleteProxy(r.ids[0])
      await core.deleteGroup(g.id)
      const s = await core.getState()
      expect(s.proxies).toHaveLength(1)
      expect(s.profiles[0].proxyId).toBeUndefined()
      expect(s.profiles[0].groupId).toBeUndefined()
    } finally {
      await core.shutdown()
    }
  })

  it('fiche, documents (sans écrasement, corbeille) et colis', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feur-core-'))
    const { host, picked, trashed } = fakeHost(dir)
    const core = createCore(host)
    try {
      const p = await core.createProfile({ name: 'Fiche', cookies })
      const u = await core.updateProfile(p.id, { identity: { firstName: 'Jean', lastName: '', email: 'jean@example.com' } })
      expect(u.identity).toEqual({ firstName: 'Jean', email: 'jean@example.com' })
      expect((await core.updateProfile(p.id, { identity: { firstName: '' } })).identity).toBeUndefined()

      const src = join(dir, 'facture.pdf')
      writeFileSync(src, 'pdf')
      picked.push(src, src)
      expect((await core.addDocuments(p.id)).map((d) => d.name).sort()).toEqual(['facture (2).pdf', 'facture.pdf'])
      await expect(core.openDocument(p.id, '../db.json')).rejects.toThrow('invalide')
      await expect(core.trashDocument('..', 'facture.pdf')).rejects.toThrow()
      await core.trashDocument(p.id, 'facture.pdf')
      expect(trashed).toEqual([join(dir, 'profiles', p.id, 'documents', 'facture.pdf')])

      expect(await core.addParcels({ numbers: '1Z999AA10123456784, 1234567890\n1234567890', carrier: 'auto', profileId: p.id, note: 'Commande' })).toBe(2)
      await expect(core.addParcels({ numbers: '1234567890', carrier: 'auto' })).rejects.toThrow('Aucun nouveau')
      const parcels = (await core.getState()).parcels
      expect(parcels.map((x) => [x.carrier, x.number, x.profileId])).toEqual([['ups', '1Z999AA10123456784', p.id], ['dhl', '1234567890', p.id]])

      await core.deleteProfile(p.id)
      expect(trashed.at(-1)).toBe(join(dir, 'profiles', p.id))
      await core.deleteParcel(parcels[0].id)
      expect((await core.getState()).parcels.map((x) => [x.number, x.profileId])).toEqual([['1234567890', undefined]])
    } finally {
      await core.shutdown()
    }
  })

  it('lancement refusé sans proxy, avec la correction proposée', { timeout: 10_000 }, async () => {
    const { host, events } = fakeHost(mkdtempSync(join(tmpdir(), 'feur-core-')))
    const core = createCore(host)
    try {
      const p = await core.createProfile({ name: 'Sans proxy', cookies })
      const r = await core.launchProfile(p.id)
      expect(r.launched).toBe(false)
      const failed = r.checks.find((c) => c.status === 'fail')
      expect(failed?.key === 'proxy' || failed?.key === 'browser').toBe(true)
      if (failed?.key === 'proxy') expect(failed.fix).toBe('changeProxy')
      expect(events.some((e) => e.type === 'launch-check')).toBe(true)
      expect((await core.getState()).running).toEqual([])
    } finally {
      await core.shutdown()
    }
  })
})
