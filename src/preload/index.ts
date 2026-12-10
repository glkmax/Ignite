import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { INVOKE_CHANNELS, type EventChannel, type LauncherAPI } from '../shared/ipc'
import { LOCALES, type Locale } from '../shared/i18n/locale'
import * as texts from '../shared/i18n/messages/portsConfig'

const EVENTS: readonly EventChannel[] = ['state:changed', 'download:progress']

// o preload roda num contexto à parte: acompanha o idioma pelo próprio estado que o main manda
let locale: Locale = 'en'
function trackLocale(state: unknown): void {
  const l = (state as { locale?: unknown } | null)?.locale
  if (LOCALES.includes(l as Locale)) locale = l as Locale
}
ipcRenderer.on('state:changed', (_e, payload: unknown) => trackLocale(payload))

const api: LauncherAPI = {
  invoke(channel, ...args) {
    if (!INVOKE_CHANNELS.includes(channel)) {
      const m = locale === 'pt-BR' ? texts.ptBR : texts.en
      return Promise.resolve({ ok: false, error: m.preload.invalidChannel })
    }
    const res = ipcRenderer.invoke(channel, ...args)
    if (channel === 'state:get') void res.then((r: { ok: boolean; data?: unknown }) => r.ok && trackLocale(r.data), () => undefined)
    return res
  },
  on(channel, cb) {
    if (!EVENTS.includes(channel)) return () => undefined
    const handler = (_e: IpcRendererEvent, payload: unknown): void => cb(payload as never)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('launcher', api)
