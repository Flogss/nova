import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { AppEvent, AppState } from '../../shared/types'
import { api, toast } from './api'

let state: AppState | null = null
const subs = new Set<() => void>()
let started = false

function set(s: AppState) {
  state = s
  subs.forEach((f) => f())
}

/** Branche le store sur l'API (une seule fois). Les fenêtres secondaires n'affichent pas les toasts de l'app. */
export function startStore(appToasts = true) {
  if (started) return
  started = true
  api.onState(set)
  api.onEvent((e) => {
    if (appToasts && e.type === 'toast') toast(e.level, e.message)
  })
  void api.getState().then((s) => {
    if (!state) set(s)
  })
}

function subscribe(cb: () => void) {
  subs.add(cb)
  return () => {
    subs.delete(cb)
  }
}

export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, () => state)
}

/** Écoute les événements du main (le handler peut changer à chaque rendu). */
export function useAppEvent(handler: (e: AppEvent) => void) {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => api.onEvent((e) => ref.current(e)), [])
}
