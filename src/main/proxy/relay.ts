import { RequestError, Server } from 'proxy-chain'
import type { ProxyProtocol } from '../../shared/types'

export interface Upstream { protocol: ProxyProtocol; host: string; port: number; username?: string; password?: string }
export interface Relay { url: string; close(): Promise<void> }

export function upstreamUrl(u: Upstream): string {
  const auth = u.username ? `${encodeURIComponent(u.username)}:${encodeURIComponent(u.password ?? '')}@` : ''
  const host = u.host.includes(':') && !u.host.startsWith('[') ? `[${u.host}]` : u.host
  return `${u.protocol}://${auth}${host}:${u.port}`
}

/**
 * Relais local sans authentification vers le proxy amont : Chrome et undici ne voient que 127.0.0.1.
 * Toujours un relais (même sans identifiants) pour que les règles de résolution DNS de Chrome restent valides.
 * En SOCKS5, proxy-chain transmet le nom d'hôte au proxy : la résolution DNS se fait côté proxy.
 * Sans amont (partage de connexion) : connexion directe, et `allow` est consulté à chaque requête ;
 * s'il renvoie false (réseau changé), la requête est refusée au lieu de partir par une autre connexion.
 */
export async function openRelay(u: Upstream | null, allow?: () => boolean): Promise<Relay> {
  const upstreamProxyUrl = u ? upstreamUrl(u) : null
  const server = new Server({
    port: 0,
    host: '127.0.0.1',
    verbose: false,
    prepareRequestFunction: () => {
      if (allow && !allow()) throw new RequestError('Partage de connexion perdu : connexion bloquée', 503)
      return { upstreamProxyUrl }
    },
  })
  await server.listen()
  return { url: `http://127.0.0.1:${server.port}`, close: () => server.close(true) }
}
