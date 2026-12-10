import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { INVOKE_CHANNELS, type EventChannel, type LauncherAPI } from '../shared/ipc'

const EVENTS: readonly EventChannel[] = ['state:changed', 'download:progress']

const api: LauncherAPI = {
  invoke(channel, ...args) {
    if (!INVOKE_CHANNELS.includes(channel)) return Promise.resolve({ ok: false, error: 'canal inválido' })
    return ipcRenderer.invoke(channel, ...args)
  },
  on(channel, cb) {
    if (!EVENTS.includes(channel)) return () => undefined
    const handler = (_e: IpcRendererEvent, payload: unknown): void => cb(payload as never)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('launcher', api)
