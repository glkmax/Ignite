/**
 * Cliente JSON-RPC 2.0 mínimo para o aria2 via WebSocket.
 * Usa o WebSocket nativo do Node embutido no Electron (sem dependência extra).
 */
import { t } from '../../shared/i18n'

export type Aria2Notification =
  | 'aria2.onDownloadStart'
  | 'aria2.onDownloadPause'
  | 'aria2.onDownloadStop'
  | 'aria2.onDownloadComplete'
  | 'aria2.onDownloadError'
  | 'aria2.onBtDownloadComplete'

export interface Aria2Status {
  gid: string
  status: 'active' | 'waiting' | 'paused' | 'error' | 'complete' | 'removed'
  totalLength: string
  completedLength: string
  downloadSpeed: string
  connections: string
  numSeeders?: string
  seeder?: 'true' | 'false'
  infoHash?: string
  followedBy?: string[]
  errorCode?: string
  errorMessage?: string
  dir?: string
  bittorrent?: { info?: { name: string } }
}

export interface Aria2File {
  path: string
  length: string
  completedLength: string
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

export class Aria2Rpc {
  private ws: WebSocket | null = null
  private nextId = 1
  private pending = new Map<number, Pending>()
  private listeners = new Set<(event: Aria2Notification, gid: string) => void>()

  constructor(
    private readonly port: number,
    private readonly secret: string
  ) {}

  /** Tenta conectar até o aria2 abrir a porta (ele leva alguns ms para subir). */
  async connect(timeoutMs = 8000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    let lastErr: unknown
    while (Date.now() < deadline) {
      try {
        await this.open()
        return
      } catch (err) {
        lastErr = err
        await new Promise((r) => setTimeout(r, 150))
      }
    }
    throw new Error(t().download.aria2NoRpc(String(lastErr)))
  }

  private open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${this.port}/jsonrpc`)
      const fail = (): void => reject(new Error(t().download.wsOpenFailed))
      ws.addEventListener('error', fail, { once: true })
      ws.addEventListener(
        'open',
        () => {
          ws.removeEventListener('error', fail)
          this.ws = ws
          ws.addEventListener('message', (ev) => this.onMessage(String(ev.data)))
          ws.addEventListener('close', () => this.onClose())
          resolve()
        },
        { once: true }
      )
    })
  }

  private onMessage(raw: string): void {
    let msg: { id?: number; result?: unknown; error?: { message: string }; method?: string; params?: { gid: string }[] }
    try {
      msg = JSON.parse(raw)
    } catch {
      return
    }
    if (typeof msg.id === 'number') {
      const p = this.pending.get(msg.id)
      if (!p) return
      this.pending.delete(msg.id)
      clearTimeout(p.timer)
      if (msg.error) p.reject(new Error(msg.error.message))
      else p.resolve(msg.result)
      return
    }
    if (msg.method && msg.params?.[0]?.gid) {
      for (const l of this.listeners) l(msg.method as Aria2Notification, msg.params[0].gid)
    }
  }

  private onClose(): void {
    this.ws = null
    for (const [, p] of this.pending) {
      clearTimeout(p.timer)
      p.reject(new Error(t().download.aria2ConnectionClosed))
    }
    this.pending.clear()
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  onNotification(cb: (event: Aria2Notification, gid: string) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  call<T>(method: string, ...params: unknown[]): Promise<T> {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error(t().download.aria2Disconnected))
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(t().download.aria2Timeout(method)))
      }, 10_000)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      ws.send(JSON.stringify({ jsonrpc: '2.0', id, method, params: [`token:${this.secret}`, ...params] }))
    })
  }

  close(): void {
    this.ws?.close()
    this.ws = null
  }
}

/** Chaves pedidas no polling: só o necessário para a UI (payload pequeno). */
export const STATUS_KEYS = [
  'gid',
  'status',
  'totalLength',
  'completedLength',
  'downloadSpeed',
  'connections',
  'numSeeders',
  'seeder',
  'infoHash',
  'followedBy',
  'errorCode',
  'errorMessage'
] as const
