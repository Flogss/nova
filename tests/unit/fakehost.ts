import type { Host } from '../../src/main/core'
import type { AppEvent } from '../../src/shared/types'

// Hôte factice : pas d'Electron, « chiffrement » réversible visible pour vérifier qu'il ne fuit pas.
export function fakeHost(dataDir: string) {
  const events: AppEvent[] = []
  const picked: string[] = []
  const trashed: string[] = []
  const opened: string[] = []
  const copied: string[] = []
  const host: Host = {
    dataDir, version: '0.0.0-test',
    seal: (s) => `x:${Buffer.from(s).toString('hex')}`,
    unseal: (s) => (s ? Buffer.from(s.slice(2), 'hex').toString() : undefined),
    display: () => ({ screen: { width: 1920, height: 1080 }, workArea: { width: 1920, height: 1040 } }),
    pushState: () => {}, pushEvent: (e) => events.push(e), showToast: () => {}, closeToast: () => {},
    saveFile: async () => undefined, openFile: async () => undefined, chooseChrome: async () => undefined,
    copyText: (t) => { copied.push(t) }, openPath: () => {}, openUrl: () => {}, popupMenu: () => {},
    openFiles: async () => picked.splice(0), trashItem: async (p) => { trashed.push(p) },
    openSheetWindow: (id) => { opened.push(`sheet:${id}`) }, openMailWindow: (id, _title, url) => { opened.push(`mail:${id}:${url}`) },
    resolveMx: async (d) => { if (d === 'maboite.example') return [{ exchange: 'mx00.ionos.fr', priority: 10 }]; throw new Error('ENOTFOUND') },
  }
  return { host, events, picked, trashed, opened, copied }
}
