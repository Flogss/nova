import { safeStorage } from 'electron'

// Mots de passe des proxys : chiffrés par le trousseau du système (Keychain, DPAPI, libsecret).
// shortcut: sans trousseau (certains Linux), simple base64 — à remplacer par une clé dérivée si besoin.
export function seal(plain: string): string {
  if (safeStorage.isEncryptionAvailable()) return `ss:${safeStorage.encryptString(plain).toString('base64')}`
  return `b64:${Buffer.from(plain, 'utf8').toString('base64')}`
}

export function unseal(sealed?: string): string | undefined {
  if (!sealed) return undefined
  try {
    if (sealed.startsWith('ss:')) return safeStorage.decryptString(Buffer.from(sealed.slice(3), 'base64'))
    if (sealed.startsWith('b64:')) return Buffer.from(sealed.slice(4), 'base64').toString('utf8')
  } catch {
    // Trousseau changé (autre machine, autre utilisateur) : le mot de passe est à ressaisir.
  }
  return undefined
}
