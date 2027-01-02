import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import './quiet'
import { detectChrome } from '../../src/main/engine/chrome'
import { openContext } from '../../src/main/engine/launcher'
import { writePrefs } from '../../src/main/engine/prefs'
import { chromeLook } from '../../src/shared/profile'
import type { Profile } from '../../src/shared/types'

type Measures = Record<string, unknown> & { polices: string; reglages: { langues: string[]; locale: string; fuseau: string } }

// Ce qu'un site peut lire dans l'app doit être ce qu'il lit dans un Chrome ordinaire réglé pareil.
// Sans fenêtre, le bandeau de Chrome n'existe pas et l'outil impose ses polices : FENETRE=1 compare aussi ces deux points.
const engine = detectChrome()
const page = readFileSync(join(import.meta.dirname, 'mesures.html'))
const size = { width: 1180, height: 760 }

it.skipIf(!engine.found)('aucune différence avec un Chrome ordinaire', { timeout: 120_000 }, async () => {
  let got: (m: Measures) => void = () => {}
  let headers = ''
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      let body = ''
      req.on('data', (d) => (body += d)).on('end', () => {
        res.end()
        got({ ...JSON.parse(body), entetes: headers })
      })
      return
    }
    if (req.url === '/') headers = req.rawHeaders.join(' ¦ ')
    res.setHeader('content-type', 'text/html').end(page)
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  const next = () => new Promise<Measures>((ok, no) => {
    got = ok
    setTimeout(() => no(new Error('page muette')), 40_000).unref()
  })
  const tmp = () => mkdtempSync(join(tmpdir(), 'feur-normal-'))
  const ordinary = async (dir: string, path = '') => {
    const args = [`--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', `--window-size=${size.width},${size.height}`, '--window-position=60,60', url + path]
    const measures = next()
    const chrome = spawn(engine.path!, process.env.FENETRE ? args : ['--headless=new', ...args], { stdio: 'ignore' })
    return measures.finally(() => chrome.kill())
  }

  try {
    const computer = await ordinary(tmp(), '?ordinateur')
    const { langues: languages, locale, fuseau: timezone } = computer.reglages
    const seed = Array.from({ length: 2000 }, (_, i) => i).find((s) => {
      const l = chromeLook(s)
      return !l.dark && l.bookmarksBar && l.minSize > 0 && l.serif === 'Georgia'
    })!
    const p = { name: 'Test', locale, languages, timezone, fingerprint: { seed, noise: false } } as unknown as Profile

    const dir = tmp()
    writePrefs(dir, p)
    const ordinaire = await ordinary(dir)
    // Les réglages tirés au sort sont vraiment ceux que voit le site.
    expect(ordinaire).toMatchObject({ 'media.prefers-color-scheme: dark': false, 'nav.webdriver': 'false', cadre: true, worker: true, debogueur: false })
    expect(ordinaire.barre).toBeGreaterThan(100) // barre de favoris affichée
    expect(ordinaire.polices).not.toBe(computer.polices)

    const ctx = await openContext({ executablePath: engine.path!, userDataDir: tmp(), profile: p, bounds: { x: 60, y: 60, ...size } })
    const measures = next()
    void ctx.pages()[0]?.goto(url)
    const app = await measures.finally(() => ctx.close())
    if (!process.env.FENETRE) app.polices = ordinaire.polices
    expect(Object.keys(app).length).toBeGreaterThan(150)
    expect(app).toEqual(ordinaire)
  } finally {
    server.close()
  }
})
