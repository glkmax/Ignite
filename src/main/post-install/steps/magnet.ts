import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { Aria2Process } from '../../download/aria2-process'
import { STATUS_KEYS, type Aria2Status } from '../../download/aria2-rpc'
import { mapStatus } from '../../download/status-map'
import { t } from '../../../shared/i18n'
import { loadState } from '../../state'

const POLL_MS = 1000
/** sem nenhum byte novo por tanto tempo = ninguém está compartilhando: falha em vez de ficar preso */
const STALL_MS = 120_000

/**
 * Baixa um magnet secundário para `dir` com um aria2 só dele (o do jogo já terminou) e espera acabar.
 * Retomável: o aria2 continua do .aria2 se o passo rodar de novo. Sem seed.
 */
export async function downloadMagnet(magnet: string, dir: string, report: (fraction: number, searching?: boolean) => void, signal?: AbortSignal): Promise<void> {
  await mkdir(dir, { recursive: true })
  const aria = new Aria2Process()
  try {
    const rpc = await aria.start({
      speedLimitKiB: loadState().speedLimitKiB,
      logFile: join(app.getPath('logs'), 'aria2-extra.log'),
      dhtFile: join(app.getPath('userData'), 'dht.dat')
    })
    signal?.throwIfAborted()
    let gid = await rpc.call<string>('aria2.addUri', [magnet], { dir })
    let isMetadata = true
    let best = -1
    let lastData = Date.now()
    report(0, true)
    for (;;) {
      signal?.throwIfAborted()
      await new Promise((r) => setTimeout(r, POLL_MS))
      signal?.throwIfAborted()
      const s = await rpc.call<Aria2Status>('aria2.tellStatus', gid, STATUS_KEYS)
      const m = mapStatus(s, isMetadata)
      if (m.kind === 'downloading' && m.completed > best) {
        best = m.completed
        lastData = Date.now()
      }
      if (m.kind !== 'complete' && Date.now() - lastData > STALL_MS) throw new Error(t().download.extraNoPeers)
      switch (m.kind) {
        case 'followed':
          gid = m.nextGid
          isMetadata = false
          break
        case 'resolving':
          report(0, true)
          break
        case 'downloading':
        case 'paused':
          if (m.total > 0) report(m.completed / m.total, m.completed === 0)
          break
        case 'complete':
          await rpc.call('aria2.forceRemove', gid).catch(() => undefined)
          await rpc.call('aria2.removeDownloadResult', gid).catch(() => undefined)
          return
        case 'error':
          throw new Error(m.message)
        case 'removed':
          throw new Error('download removed')
      }
    }
  } finally {
    await aria.stop()
  }
}
