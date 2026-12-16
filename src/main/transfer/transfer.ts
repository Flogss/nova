import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Manifest } from '../../shared/types'
import { ManifestZ } from '../../shared/schemas'

export const BAD_FILE = 'Mot de passe incorrect ou fichier corrompu'
const MAGIC = Buffer.from('NOVAP1')
const HEADER = MAGIC.length + 16 + 12 + 16

const deriveKey = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 2 ** 20 }, (e, k) => (e ? reject(e) : resolve(k))))

/** « NOVAP1 » + sel (16) + IV (12) + tag (16) + AES-256-GCM(gzip(JSON)). */
export async function encryptManifest(m: Manifest, password: string): Promise<Buffer> {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', await deriveKey(password, salt), iv)
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(m))), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body])
}

/** Déchiffre et valide ; toute erreur (mot de passe, altération, format) donne le même message. */
export async function decryptManifest(buf: Buffer, password: string): Promise<Manifest> {
  if (buf.length <= HEADER || !buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error(BAD_FILE)
  try {
    const salt = buf.subarray(6, 22)
    const decipher = createDecipheriv('aes-256-gcm', await deriveKey(password, salt), buf.subarray(22, 34))
    decipher.setAuthTag(buf.subarray(34, HEADER))
    const plain = Buffer.concat([decipher.update(buf.subarray(HEADER)), decipher.final()])
    return ManifestZ.parse(JSON.parse(gunzipSync(plain, { maxOutputLength: 512 * 2 ** 20 }).toString('utf8')))
  } catch {
    throw new Error(BAD_FILE)
  }
}

// Seuls ces fichiers de Default/ voyagent ; les noms viennent d'un fichier importé, donc liste blanche stricte.
const FILE_KEY = /^(History|Bookmarks|Local Storage\/leveldb\/[\w-][\w.-]*)$/
const SKIP = new Set(['LOCK', 'LOG', 'LOG.old'])

/** Historique, favoris et localStorage (fichiers leveldb) d'un dossier Chrome fermé, en base64. */
export function readProfileFiles(chromeDir: string): Record<string, string> {
  const base = join(chromeDir, 'Default')
  const keys = ['History', 'Bookmarks']
  const ls = join(base, 'Local Storage', 'leveldb')
  if (existsSync(ls)) for (const f of readdirSync(ls)) if (!SKIP.has(f)) keys.push(`Local Storage/leveldb/${f}`)
  const files: Record<string, string> = {}
  for (const k of keys) {
    const path = join(base, ...k.split('/'))
    if (FILE_KEY.test(k) && existsSync(path)) files[k] = readFileSync(path).toString('base64')
  }
  return files
}

export function writeProfileFiles(chromeDir: string, files: Record<string, string>) {
  for (const [k, b64] of Object.entries(files)) {
    if (!FILE_KEY.test(k)) throw new Error(BAD_FILE)
    const path = join(chromeDir, 'Default', ...k.split('/'))
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, Buffer.from(b64, 'base64'))
  }
}
