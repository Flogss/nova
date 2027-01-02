import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { DbFile } from '../../shared/types'
import { DbFileZ } from '../../shared/schemas'
import { DEFAULT_SETTINGS } from '../../shared/constants'

const KEEP_SESSIONS_MS = 120 * 86_400_000

export const emptyDb = (): DbFile => ({ version: 1, profiles: [], proxies: [], groups: [], sessions: [], settings: structuredClone(DEFAULT_SETTINGS), parcels: [], mails: [], mailboxes: [], hiddenSenders: [], messages: [], noiseOff: true })

/**
 * Charge db.json et le valide. Fichier illisible → renommé en db.corrupt-<horodatage>.json, base vide.
 * Au démarrage aucun navigateur ne tourne : les états transitoires repassent à « ready ».
 */
export function loadDb(file: string, now = Date.now()): { db: DbFile; corrupt?: string } {
  if (!existsSync(file)) return { db: emptyDb() }
  let db: DbFile
  try {
    db = DbFileZ.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    const corrupt = file.replace(/\.json$/, `.corrupt-${now}.json`)
    renameSync(file, corrupt)
    return { db: emptyDb(), corrupt }
  }
  for (const p of db.profiles) {
    if (p.status === 'running' || p.status === 'generating' || p.status === 'warming') p.status = 'ready'
  }
  if (!db.noiseOff) {
    // Activé d'office jusqu'ici, alors que les pièges courants des sites le repèrent : coupé une fois, puis libre à chacun.
    for (const p of db.profiles) p.fingerprint.noise = false
    db.settings.noiseDefault = false
    db.noiseOff = true
  }
  db.sessions = db.sessions.filter((s) => now - Date.parse(s.startedAt) < KEEP_SESSIONS_MS)
  return { db }
}

/** Écriture atomique : .tmp puis rename ; la version précédente reste dans .bak. */
export function saveDbSync(file: string, db: DbFile) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(db))
  if (existsSync(file)) copyFileSync(file, `${file}.bak`)
  renameSync(tmp, file)
}

/** Sauvegarde regroupée (300 ms) ; `flush()` écrit tout de suite (fermeture de l'app). */
export function createSaver(file: string, get: () => DbFile) {
  let timer: NodeJS.Timeout | undefined
  const flush = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
    saveDbSync(file, get())
  }
  return {
    schedule() {
      timer ??= setTimeout(flush, 300)
    },
    flush,
  }
}
