/// <reference lib="dom" />
import { setTimeout as wait } from 'node:timers/promises'
import type { BrowserContext, Page } from 'patchright'
import type { CountryCode } from '../../shared/types'
import { randInt, shuffle } from '../../shared/random'
import { acceptConsent } from './consent'
import { SITES, baseDomain } from './sites'

export interface RobotRun {
  /** accéléré = génération à la création (3 onglets) ; normal = réchauffement (1 onglet, lecture longue). */
  mode: 'accelerated' | 'normal'
  country: CountryCode
  /** Site cible : au plus une visite, à la fin, page d'accueil seulement. */
  target?: { domain: string; url: string }
  /** Domaines déjà visités (mode normal : 40 % des visites). */
  known: string[]
  cookieTarget: number
  signal: AbortSignal
  /** Au plus toutes les 500 ms, puis une dernière fois à la fin. */
  onProgress: (cookies: number) => void
  log?: (msg: string) => void
  /** Tests : liste imposée à la place de celle du pays. */
  sites?: string[]
}

export interface RobotResult { cookies: number; domains: string[]; visits: number }

type Range = [number, number]
const rnd = ([min, max]: Range) => min + Math.random() * (max - min)
const sleep = (ms: number, signal: AbortSignal) => wait(Math.max(1, ms), undefined, { signal }).catch(() => {})
// Liens à ne jamais suivre : connexion, compte, panier, abonnement…
const SKIP_LINK = /log-?in|sign-?in|sign-?up|account|compte|connexion|inscription|register|subscribe|abonn|panier|cart|checkout|logout|mailto:|tel:|javascript:/i

/** Lecture : 2 à 4 défilements à la molette (120 à 600 px, pauses de 300 à 1 200 ms), puis attente jusqu'à la durée tirée. */
async function read(page: Page, seconds: Range, signal: AbortSignal) {
  const end = Date.now() + rnd(seconds) * 1000
  for (let i = randInt(Math.random, 2, 4); i > 0 && !signal.aborted; i--) {
    await sleep(rnd([300, 1200]), signal)
    await page.mouse.wheel(0, randInt(Math.random, 120, 600))
  }
  await sleep(end - Date.now(), signal)
}

/** Clique (à la souris) un lien interne visible au hasard ; false s'il n'y en a pas. */
async function clickInternal(page: Page): Promise<boolean> {
  const at = await page.evaluate((skip) => {
    const re = new RegExp(skip, 'i')
    const ok = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => {
      const r = a.getBoundingClientRect()
      return a.hostname === location.hostname && a.target !== '_blank' && a.pathname !== location.pathname && !re.test(a.href)
        && r.width > 20 && r.height > 8 && r.top > 0 && r.bottom < innerHeight
    })
    const a = ok[Math.floor(Math.random() * ok.length)]
    if (!a) return null
    const r = a.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, SKIP_LINK.source)
  if (!at) return false
  await page.mouse.click(at.x, at.y)
  await page.waitForLoadState('domcontentloaded', { timeout: 20_000 })
  return true
}

/**
 * Un passage complet dans un contexte déjà lancé (proxy, empreinte et fenêtre réduite gérés par l'appelant).
 * Les erreurs de site sont journalisées puis ignorées ; l'annulation passe par `signal` (et la fermeture du contexte).
 */
export async function runRobot(ctx: BrowserContext, r: RobotRun): Promise<RobotResult> {
  const accelerated = r.mode === 'accelerated'
  const deadline = Date.now() + (accelerated ? 12 : 15) * 60_000
  const own = new Set<Page>()
  // Popups ouvertes par les sites : fermées aussitôt (nos propres onglets sont enregistrés avant le délai).
  const closePopup = (p: Page) => setTimeout(() => own.has(p) || p.close().catch(() => {}), 1500)
  ctx.on('page', closePopup)
  const open = async () => {
    const first = own.size === 0 ? ctx.pages()[0] : undefined
    const p = first ?? (await ctx.newPage())
    own.add(p)
    p.on('dialog', (d) => d.dismiss().catch(() => {}))
    return p
  }

  const domains = new Set<string>()
  let visits = 0
  let cookies = 0
  let lastEmit = 0
  const progress = async (final = false) => {
    cookies = (await ctx.cookies().catch(() => null))?.length ?? cookies
    if (final || Date.now() - lastEmit >= 500) {
      lastEmit = Date.now()
      r.onProgress(cookies)
    }
  }
  const stopped = (page: Page) => r.signal.aborted || page.isClosed() || Date.now() > deadline

  const visit = async (page: Page, domain: string, url: string, readFor: Range, linkChance: number, afterLink: Range) => {
    visits++
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
      await acceptConsent(page)
      await read(page, readFor, r.signal)
      if (!r.signal.aborted && Math.random() < linkChance && (await clickInternal(page))) {
        await acceptConsent(page, 1000)
        await read(page, afterLink, r.signal)
      }
      domains.add(baseDomain(domain))
    } catch (e) {
      r.log?.(`${url} : ${(e instanceof Error ? e.message : String(e)).split('\n')[0]}`)
    }
    await progress()
  }

  const queue = shuffle((r.sites ?? SITES[r.country]).filter((d) => d !== r.target?.domain))
  try {
    if (accelerated) {
      const worker = async (page: Page) => {
        while (!stopped(page) && cookies < r.cookieTarget && visits < 150) {
          const d = queue.shift()
          if (!d) return
          await visit(page, d, `https://${d}/`, [3, 8], 0.3, [3, 6])
        }
      }
      const pages = [await open(), await open(), await open()]
      await Promise.all(pages.map(worker))
    } else {
      const page = await open()
      const known = r.known.filter((d) => d !== r.target?.domain)
      for (let n = randInt(Math.random, 6, 15); n > 0 && !stopped(page); n--) {
        const d = known.length && (Math.random() < 0.4 || !queue.length) ? known[Math.floor(Math.random() * known.length)] : queue.shift()
        if (!d) break
        await visit(page, d, `https://${d}/`, [15, 60], 0.4, [15, 60])
      }
    }
    const page = [...own].find((p) => !p.isClosed())
    if (r.target && page && !r.signal.aborted) await visit(page, r.target.domain, r.target.url, [3, 8], 0, [0, 0])
    await progress(true)
  } finally {
    ctx.off('page', closePopup)
  }
  return { cookies, domains: [...domains], visits }
}
