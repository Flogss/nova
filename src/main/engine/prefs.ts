import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Profile } from '../../shared/types'

type Prefs = Record<string, Record<string, unknown> | undefined>

/**
 * Fusionne nos préférences dans <userDataDir>/Default/Preferences avant chaque lancement :
 * langues acceptées, WebRTC limité au proxy, nom du profil, fermeture propre (pas de bulle « restaurer »).
 */
export function writePrefs(userDataDir: string, p: Pick<Profile, 'name' | 'languages'>) {
  const dir = join(userDataDir, 'Default')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'Preferences')
  let prefs: Prefs = {}
  try {
    prefs = JSON.parse(readFileSync(file, 'utf8')) as Prefs
  } catch {
    // Premier lancement (ou fichier illisible) : Chrome complétera le reste.
  }
  prefs.intl = { ...prefs.intl, accept_languages: p.languages.join(',') }
  prefs.webrtc = { ...prefs.webrtc, ip_handling_policy: 'disable_non_proxied_udp', multiple_routes_enabled: false, nonproxied_udp_enabled: false }
  prefs.profile = { ...prefs.profile, name: p.name, exit_type: 'Normal', exited_cleanly: true }
  prefs.browser = { ...prefs.browser, check_default_browser: false }
  writeFileSync(file, JSON.stringify(prefs))
}
