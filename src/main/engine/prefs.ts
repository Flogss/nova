import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromeLook } from '../../shared/profile'
import type { Profile } from '../../shared/types'

type Tree = { [key: string]: unknown }
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)
/** Ajoute `b` dans `a` sans toucher au reste. */
const merge = (a: Tree, b: Tree): Tree => {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = isTree(v) ? merge(isTree(a[k]) ? a[k] : {}, v) : v
  return out
}

/**
 * Fusionne nos préférences dans <userDataDir>/Default/Preferences avant chaque lancement :
 * langues acceptées, WebRTC limité au proxy, nom du profil, fermeture propre (pas de bulle « restaurer »), réglages tirés au sort.
 */
export function writePrefs(userDataDir: string, p: Pick<Profile, 'name' | 'languages' | 'fingerprint'>) {
  const dir = join(userDataDir, 'Default')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'Preferences')
  let prefs: Tree = {}
  try {
    prefs = JSON.parse(readFileSync(file, 'utf8')) as Tree
  } catch {
    // Premier lancement (ou fichier illisible) : Chrome complétera le reste.
  }
  prefs = merge(prefs, {
    intl: { accept_languages: p.languages.join(',') },
    webrtc: { ip_handling_policy: 'disable_non_proxied_udp', multiple_routes_enabled: false, nonproxied_udp_enabled: false },
    profile: { name: p.name, exit_type: 'Normal', exited_cleanly: true },
    browser: { check_default_browser: false },
  })
  const { seed } = p.fingerprint
  if (!isTree(prefs.feur) || prefs.feur.seed !== seed) {
    // Une seule fois par tirage : ce que la personne change ensuite dans Chrome est gardé.
    const look = chromeLook(seed)
    const font = (name: string) => ({ Zyyy: name })
    prefs = merge(prefs, {
      feur: { seed },
      browser: { theme: { color_scheme2: look.dark ? 2 : 1 } },
      bookmark_bar: { show_on_all_tabs: look.bookmarksBar },
      webkit: {
        webprefs: {
          minimum_font_size: look.minSize,
          default_fixed_font_size: look.monoSize,
          fonts: { standard: font(look.serif), serif: font(look.serif), sansserif: font(look.sans), fixed: font(look.mono) },
        },
      },
    })
  }
  writeFileSync(file, JSON.stringify(prefs))
}
