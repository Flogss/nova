import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { API_METHODS } from '../shared/api'
import type { Api, AppEvent, AppState } from '../shared/types'

type IpcResult = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } }

const api: Record<string, unknown> = {}
for (const m of API_METHODS) {
  api[m] = async (...args: unknown[]) => {
    const r = (await ipcRenderer.invoke('api', m, args)) as IpcResult
    if (!r.ok) throw new Error(r.error.message)
    return r.data
  }
}

const subscribe = <T>(channel: string) => (cb: (v: T) => void) => {
  const listener = (_e: IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}
api.onState = subscribe<AppState>('state')
api.onEvent = subscribe<AppEvent>('event')

contextBridge.exposeInMainWorld('api', api as unknown as Api)
