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
  /** Position de la fenêtre (cascade calculée par l'appelant, sert aussi à placer le toast). */
  position: { x: number; y: number }
  /** Robot de réchauffement : son coupé. */
  robot?: boolean
}

/**
 * Lance le vrai Google Chrome avec le dossier du profil. On ne touche ni à l'user-agent ni aux en-têtes
 * (ils resteraient incohérents avec les Client Hints) : seuls langue, fuseau, position, WebRTC et DNS sont réglés.
 */
export async function openContext(s: ContextSpec): Promise<BrowserContext> {
  const p = s.profile
  writePrefs(s.userDataDir, p)
  const { width, height } = p.fingerprint.window
  const args = [
    `--window-size=${width},${height}`,
    `--window-position=${s.position.x},${s.position.y}`,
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
    viewport: null,
    proxy: s.proxyUrl ? { server: s.proxyUrl } : undefined,
    timezoneId: p.timezone,
    geolocation: p.geolocation,
    args,
    env,
    acceptDownloads: !s.robot,
  })
  if (p.fingerprint.noise) await ctx.addInitScript({ content: `${noiseSrc}(${p.fingerprint.seed >>> 0})` })
  if (process.platform === 'darwin') {
    // shortcut: sur macOS, Intl suit la langue du système malgré --lang ; forcé page par page (les workers gardent celle du système).
    const setLocale = (page: Page) => {
      ctx.newCDPSession(page).then((cdp) => cdp.send('Emulation.setLocaleOverride', { locale: p.locale })).catch(() => {})
    }
    ctx.pages().forEach(setLocale)
    ctx.on('page', setLocale)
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
