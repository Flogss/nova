import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir, release } from 'node:os'
import { dirname, join } from 'node:path'
import type { EngineInfo, Os } from '../../shared/types'

export const currentOs = (): Os => (process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux')

const run = (cmd: string, args: string[]) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

export function osLabel(os: Os = currentOs()): string {
  if (os === 'windows') return Number(release().split('.')[2]) >= 22000 ? 'Windows 11' : 'Windows 10'
  if (os === 'macos') {
    const v = run('sw_vers', ['-productVersion']).split('.')[0]
    return v ? `macOS ${v}` : 'macOS'
  }
  return 'Linux'
}

export const cmpVersion = (a: string, b: string) => {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/** Application macOS : exécutable et version lus dans Info.plist (fonctionne aussi pour Chrome Beta ou Chromium). */
function macApp(app: string) {
  const plist = join(app, 'Contents', 'Info.plist')
  if (!existsSync(plist)) return undefined
  const path = join(app, 'Contents', 'MacOS', run('plutil', ['-extract', 'CFBundleExecutable', 'raw', plist]) || 'Google Chrome')
  return existsSync(path) ? { path, version: run('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist]) } : undefined
}

/** Windows : chrome.exe ne donne pas sa version en ligne de commande, mais son dossier contient un sous-dossier par version. */
function winExe(path: string) {
  if (!existsSync(path)) return undefined
  const versions = readdirSync(dirname(path)).filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
  return { path, version: versions.sort(cmpVersion).at(-1) ?? '' }
}

function linuxExe(path: string) {
  if (!existsSync(path)) return undefined
  return { path, version: /(\d+\.\d+\.\d+\.\d+)/.exec(run(path, ['--version']))?.[1] ?? '' }
}

function locate(os: Os, customPath?: string) {
  if (os === 'macos') {
    if (customPath) {
      const i = customPath.indexOf('.app')
      return i >= 0 ? macApp(customPath.slice(0, i + 4)) : linuxExe(customPath)
    }
    return macApp('/Applications/Google Chrome.app') ?? macApp(join(homedir(), 'Applications', 'Google Chrome.app'))
  }
  if (os === 'windows') {
    if (customPath) return winExe(customPath)
    const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean) as string[]
    for (const r of roots) {
      const found = winExe(join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      if (found) return found
    }
    return undefined
  }
  for (const p of customPath ? [customPath] : ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/opt/google/chrome/chrome']) {
    const found = linuxExe(p)
    if (found) return found
  }
  return undefined
}

/** Google Chrome installé (ou chemin personnalisé des réglages). Sans version lisible, il est considéré comme absent. */
export function detectChrome(customPath?: string): EngineInfo {
  const os = currentOs()
  const base = { os, osLabel: osLabel(os) }
  const found = locate(os, customPath)
  if (!found?.version) return { found: false, path: found?.path, ...base }
  return { found: true, path: found.path, version: found.version, major: Number(found.version.split('.')[0]), ...base }
}
