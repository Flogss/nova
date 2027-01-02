import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import './quiet'
import { detectChrome } from '../../src/main/engine/chrome'
import { minimizeWindow, openContext } from '../../src/main/engine/launcher'
import { runRobot } from '../../src/main/robot/robot'
import type { Profile } from '../../src/shared/types'

// Vrai Chrome, hors ligne : toutes les requêtes https sont servies localement par ctx.route.
const engine = detectChrome()
const html = (host: string) => `<!doctype html><title>${host}</title><body style="height:4000px">
<button id="didomi-notice-agree-button" onclick="document.cookie='consent=1;max-age=86400';this.remove()">J'accepte</button>
<p><a href="/article-1" style="display:inline-block;width:200px;height:30px">Article 1</a> <a href="/compte" style="display:inline-block;width:200px;height:30px">Mon compte</a></p>
<script>document.cookie = 'visit=' + location.pathname.length + ';max-age=86400'</script>`

const profile = { name: 'Robot', locale: 'fr-FR', languages: ['fr-FR', 'fr'], timezone: 'Europe/Paris', fingerprint: { seed: 7, noise: true, window: { width: 800, height: 600 } } } as unknown as Profile

describe.skipIf(!engine.found)('robot', () => {
  it('mode accéléré : consentement, cookies, site cible visité en dernier', { timeout: 120_000 }, async () => {
    const ctx = await openContext({ executablePath: engine.path!, userDataDir: mkdtempSync(join(tmpdir(), 'feur-robot-')), profile, bounds: { x: 80, y: 80, width: 800, height: 600 }, robot: true })
    const docs: string[] = []
    try {
      await ctx.route('https://**/*', (route) => {
        const u = new URL(route.request().url())
        if (route.request().resourceType() === 'document') docs.push(u.host + u.pathname)
        if (u.pathname === '/favicon.ico') return route.fulfill({ status: 404 })
        return route.fulfill({ contentType: 'text/html', body: html(u.host) })
      })
      await minimizeWindow(ctx, ctx.pages()[0]!)
      const progress: number[] = []
      const res = await runRobot(ctx, {
        mode: 'accelerated', country: 'FR', known: [], cookieTarget: 8, signal: new AbortController().signal,
        sites: ['un.test', 'deux.test', 'trois.test', 'quatre.test', 'cinq.test', 'six.test', 'cible.test'],
        target: { domain: 'cible.test', url: 'https://www.cible.test/' },
        onProgress: (n) => progress.push(n),
      })
      expect(res.domains).toContain('cible.test')
      expect(docs.at(-1)).toBe('www.cible.test/')
      expect(docs.filter((d) => d.startsWith('cible.test')).length).toBe(0)
      expect(docs.some((d) => d.endsWith('/compte'))).toBe(false)
      expect(res.cookies).toBeGreaterThanOrEqual(8)
      expect(progress.at(-1)).toBe(res.cookies)
      const names = (await ctx.cookies()).map((c) => c.name)
      expect(names).toContain('consent')
    } finally {
      await ctx.close()
    }
  })

  it('annulation : s’arrête vite', { timeout: 60_000 }, async () => {
    const ctx = await openContext({ executablePath: engine.path!, userDataDir: mkdtempSync(join(tmpdir(), 'feur-robot-')), profile, bounds: { x: 80, y: 80, width: 800, height: 600 }, robot: true })
    try {
      await ctx.route('https://**/*', (route) => route.fulfill({ contentType: 'text/html', body: html('x') }))
      const ac = new AbortController()
      setTimeout(() => ac.abort(), 1500)
      const t = Date.now()
      await runRobot(ctx, { mode: 'normal', country: 'FR', known: [], cookieTarget: 100, signal: ac.signal, sites: ['a.test', 'b.test'], onProgress: () => {} })
      expect(Date.now() - t).toBeLessThan(5000)
    } finally {
      await ctx.close()
    }
  })
})
