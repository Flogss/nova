import { promises as dns } from 'node:dns'
import { DNSBL_ZONES } from '../../shared/constants'

export type Resolve4 = (name: string) => Promise<string[]>

const resolver = new dns.Resolver({ timeout: 4000, tries: 1 })
const defaultResolve: Resolve4 = (name) => resolver.resolve4(name)

/**
 * Listes noires DNS sur l'IPv4 de sortie. `listed` : true / false, ou null si non vérifiable
 * (IPv6, refus de Spamhaus pour les résolveurs publics en 127.255.255.x, erreur ou délai DNS).
 */
export async function checkDnsbl(ip: string, resolve: Resolve4 = defaultResolve): Promise<{ zone: string; listed: boolean | null }[]> {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  return Promise.all(
    DNSBL_ZONES.map(async (zone) => {
      if (!m) return { zone, listed: null }
      try {
        const answers = await resolve(`${m[4]}.${m[3]}.${m[2]}.${m[1]}.${zone}`)
        if (answers.some((a) => a.startsWith('127.255.255.'))) return { zone, listed: null }
        // 127.0.0.10/11 = PBL de Spamhaus : plage résidentielle déclarée par le FAI, normale pour un proxy résidentiel.
        return { zone, listed: answers.some((a) => a.startsWith('127.') && a !== '127.0.0.10' && a !== '127.0.0.11') }
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code
        return { zone, listed: code === 'ENOTFOUND' || code === 'ENODATA' ? false : null }
      }
    }),
  )
}
