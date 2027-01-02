/// <reference lib="dom" />
import { execFileSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import './quiet'
import { detectChrome } from '../../src/main/engine/chrome'
import { openContext } from '../../src/main/engine/launcher'
import { evaluateLeaks, probePage } from '../../src/main/engine/checks'
import type { Profile } from '../../src/shared/types'

// Vrai Google Chrome, sans proxy, uniquement sur une page locale. L'appel ipify de la sonde est intercepté.
const engine = detectChrome()
const PAGE = `<!doctype html><canvas id="c" width="220" height="60"></canvas><script>
const x = document.getElementById('c').getContext('2d')
x.fillStyle = '#f60'; x.fillRect(10, 5, 120, 40); x.fillStyle = '#069'; x.font = '18px Arial'; x.fillText('Feur ✓ 123', 4, 30)
</script>`

let server: Server
let url = ''
beforeAll(async () => {
  server = createServer((_req, res) => res.end(PAGE))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
})
afterAll(() => server?.close())

const profile = (seed: number, noise = true) =>
  ({
    name: 'Test', locale: 'de-DE', languages: ['de-DE', 'de', 'en'], timezone: 'Asia/Tokyo',
    fingerprint: { seed, noise, os: 'macos', osLabel: 'macOS', browserMajor: engine.major ?? 0, window: { width: 900, height: 700 }, screen: { width: 1920, height: 1080 } },
  }) as unknown as Profile

async function run(p: Profile) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'feur-engine-'))
  const ctx = await openContext({ executablePath: engine.path!, userDataDir, profile: p, bounds: { x: 60, y: 60, width: 900, height: 700 } })
  try {
    // Protection de Chrome coupée = bandeau « --no-sandbox » et sites piégés moins bien contenus.
    const command = execFileSync('ps', ['-axo', 'command='], { encoding: 'utf8' }).split('\n').find((l) => l.includes(userDataDir) && !l.includes('--type='))
    expect(command).toBeTruthy()
    expect(command).not.toContain('--no-sandbox')
    expect(ctx.pages()).toHaveLength(1)
    await ctx.route('https://api.ipify.org/**', (r) => r.fulfill({ json: { ip: '203.0.113.7' } }))
    const page = ctx.pages()[0] ?? (await ctx.newPage())
    await page.goto(url)
    const seen = await page.evaluate(
      () => {
        const c = document.getElementById('c') as HTMLCanvasElement
        return {
          a: c.toDataURL(), b: c.toDataURL(),
          toString: Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL),
          name: HTMLCanvasElement.prototype.toDataURL.name,
          lang: navigator.language, langs: [...navigator.languages], tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          dateLocale: new Intl.NumberFormat().resolvedOptions().locale, webdriver: navigator.webdriver,
        }
      },
      undefined,
      { isolatedContext: false },
    )
    const probe = await probePage(page)
    return { seen, probe }
  } finally {
    await ctx.close()
  }
}

describe.skipIf(!engine.found)('moteur Chrome', () => {
  it('langue, fuseau, bruit déterministe par graine, sonde de fuites', { timeout: 90_000 }, async () => {
    const a = await run(profile(111))
    const b = await run(profile(222))
    const raw = await run(profile(111, false))

    expect(a.seen).toMatchObject({ lang: 'de-DE', langs: ['de-DE', 'de', 'en'], tz: 'Asia/Tokyo', webdriver: false, name: 'toDataURL' })
    expect(a.seen.toString).toBe('function toDataURL() { [native code] }')
    expect(a.seen.a).toBe(a.seen.b)
    expect(a.seen.a).not.toBe(b.seen.a)
    expect(a.seen.a).not.toBe(raw.seen.a)
    if (process.platform === 'darwin') expect(a.seen.dateLocale).toBe('de') // comme un vrai Chrome allemand

    expect(a.probe).toMatchObject({ ip: '203.0.113.7', timezone: 'Asia/Tokyo', language: 'de-DE', webrtcIps: [], webdriver: false })
    const verdict = evaluateLeaks(profile(111), a.probe, { realIp: '198.51.100.1', seedUnique: true })
    expect(verdict.failed).toBeUndefined()
    expect(verdict.check.webrtcLeak).toBe(false)
  })
})
