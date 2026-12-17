import { networkInterfaces } from 'node:os'

type Ifaces = ReturnType<typeof networkInterfaces>

// Réseaux locaux sans accès internet (machines virtuelles, partage Internet, AirDrop) : ignorés.
// Les VPN (utun, ipsec) comptent : ils changent l'IP de sortie.
const VIRTUAL = /^(bridge|vmnet|vboxnet|docker|veth|vethernet|llw|awdl|anpi)/i
const IPHONE_CLIENT = /^172\.20\.10\.(?:[2-9]|1[0-4])$/

/** Adresses IPv4 des interfaces réelles, triées : si elles changent, l'ordinateur a changé de réseau. */
export function networkSignature(ifaces: Ifaces = networkInterfaces()): string {
  return Object.entries(ifaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, xs]) => (xs ?? []).filter((x) => x.family === 'IPv4' && !x.internal).map((x) => x.address))
    .sort()
    .join(',')
}

/**
 * Ordinateur relié seulement au partage de connexion d'un iPhone (Wi-Fi, USB ou Bluetooth : adresse en 172.20.10.0/28).
 * Un autre réseau actif en même temps (Ethernet, VPN…) pourrait porter la sortie : on ne conclut rien.
 */
export function onIphoneHotspot(signature: string) {
  const xs = signature.split(',').filter(Boolean)
  return xs.length > 0 && xs.every((a) => IPHONE_CLIENT.test(a))
}
