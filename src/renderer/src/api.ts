import type { Api } from '../../shared/types'

/** window.api (Electron) ou l'API simulée (mode démo) ; fixée une fois au démarrage. */
export let api = null as unknown as Api
export function setApi(a: Api) {
  api = a
}

export type ToastLevel = 'success' | 'info' | 'error'
export interface ToastItem { id: number; level: ToastLevel; message: string }

const toastSubs = new Set<(t: ToastItem) => void>()
let nextToast = 1

export function toast(level: ToastLevel, message: string) {
  const t = { id: nextToast++, level, message }
  toastSubs.forEach((f) => f(t))
}

export function onToast(f: (t: ToastItem) => void): () => void {
  toastSubs.add(f)
  return () => {
    toastSubs.delete(f)
  }
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Exécute un appel d'API : en cas d'erreur, toast rouge et `undefined`. */
export async function run<T>(p: Promise<T>, okMessage?: string): Promise<T | undefined> {
  try {
    const r = await p
    if (okMessage) toast('success', okMessage)
    return r
  } catch (e) {
    toast('error', errMsg(e))
    return undefined
  }
}
