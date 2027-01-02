import { chromium, type BrowserContext, type Page } from 'patchright'
import type { Profile } from '../../shared/types'
import { writePrefs } from './prefs'
import noiseSrc from './noise.js?raw'

export interface ContextSpec {
  executablePath: string
  userDataDir: string
  /** Relais local http://127.0.0.1:port vers le proxy du profil. */
  proxyUrl?: string
  profile: Profile
  /** Place de la fenêtre à l'écran, calculée par l'appelant. */
  bounds: { x: number; y: number; width: number; height: number }
  /** Robot de réchauffement : son coupé. */
  robot?: boolean
}

/** Langue des dates et des nombres dans un vrai Chrome : celle de son interface, « fr » et non « fr-FR ». */
const uiLocale = (l: string) => (/^(en-US|pt|zh)/.test(l) ? l : l.startsWith('en') ? 'en-GB' : l.split('-')[0])

/**
 * Lance le vrai Google Chrome avec le dossier du profil. On ne touche ni à l'user-agent ni aux en-têtes
 * (ils resteraient incohérents avec les Client Hints) : seuls langue, fuseau, position, WebRTC et DNS sont réglés.
 */
export async function openContext(s: ContextSpec): Promise<BrowserContext> {
  const p = s.profile
  writePrefs(s.userDataDir, p)
  const args = [
    `--window-size=${s.bounds.width},${s.bounds.height}`,
    `--window-position=${s.bounds.x},${s.bounds.y}`,
    `--lang=${p.locale}`,
    `--accept-lang=${p.languages.join(',')}`,
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  ]
  // Tout passe par le proxy : aucune résolution DNS locale, sauf pour joindre le relais.
  if (s.proxyUrl) args.push('--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost')
  if (s.robot) args.push('--mute-audio')
  const env: Record<string, string | undefined> = { ...process.env, TZ: p.timezone }
  if (process.platform === 'linux') Object.assign(env, { LANG: `${p.locale.replace('-', '_')}.UTF-8`, LANGUAGE: p.languages.join(':') })

  const ctx = await chromium.launchPersistentContext(s.userDataDir, {
    executablePath: s.executablePath,
    headless: false,
    chromiumSandbox: true, // sinon l'outil coupe la protection de Chrome contre les sites piégés
    viewport: null,
    colorScheme: null, // le thème vient des préférences du profil, pas de l'outil
    proxy: s.proxyUrl ? { server: s.proxyUrl } : undefined,
    timezoneId: p.timezone,
    geolocation: p.geolocation,
    args,
    env,
    acceptDownloads: !s.robot,
  })
  if (p.fingerprint.noise) await ctx.addInitScript({ content: `${noiseSrc}(${p.fingerprint.seed >>> 0})` })
  // Chrome signale nos réglages par un bandeau, attaché à son premier onglet : gênant, et un site le devine à la hauteur de la barre.
  const first = ctx.pages().find((x) => x.url() === 'about:blank')
  const page = first && (await ctx.newPage())
  await first?.close()
  if (process.platform === 'darwin') {
    // shortcut: sur macOS, Intl suit la langue du système malgré --lang ; forcé page par page.
    const setLocale = (x: Page) => ctx.newCDPSession(x).then((cdp) => cdp.send('Emulation.setLocaleOverride', { locale: uiLocale(p.locale) })).catch(() => {})
    ctx.on('page', (x) => void setLocale(x))
    if (page) await setLocale(page)
  }
  return ctx
}

/** Réduit la fenêtre (robot de réchauffement) : jamais de mode headless, trop facile à repérer. */
export async function minimizeWindow(ctx: BrowserContext, page: Page) {
  const cdp = await ctx.newCDPSession(page)
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } })
  await cdp.detach()
}
