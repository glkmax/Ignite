import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { app } from 'electron'
import { t } from '../../shared/i18n'
import { Aria2Rpc } from './aria2-rpc'
import { resolveTrackers } from './trackers'

/** Caminho do aria2c.exe: em dev vem de resources/bin; empacotado, de resources/bin do instalador. */
export function aria2Binary(): string {
  const base = app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')
  return join(base, process.platform === 'win32' ? 'aria2c.exe' : 'aria2c')
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

export interface Aria2Options {
  speedLimitKiB: number
  logFile: string
  /** tabela DHT salva entre execuções: na segunda vez os pares aparecem bem mais rápido */
  dhtFile: string
  /** trackers extras para os magnets; se omitido, usa a lista pública resolvida automaticamente */
  trackers?: string[]
}

/**
 * Sobe o aria2c como processo filho, preso ao loopback com segredo aleatório.
 * --stop-with-process garante que ele morre se o launcher cair.
 */
export class Aria2Process {
  private child: ChildProcess | null = null
  rpc: Aria2Rpc | null = null

  get running(): boolean {
    return this.child !== null && this.child.exitCode === null && this.rpc?.connected === true
  }

  async start(opts: Aria2Options): Promise<Aria2Rpc> {
    if (this.running && this.rpc) return this.rpc
    const bin = aria2Binary()
    if (!existsSync(bin)) throw new Error(t().download.aria2NotFound(bin))

    const trackers = opts.trackers ?? (await resolveTrackers())
    const port = await freePort()
    const secret = randomBytes(24).toString('hex')
    const args = [
      '--enable-rpc=true',
      `--rpc-listen-port=${port}`,
      '--rpc-listen-all=false',
      '--rpc-allow-origin-all=false',
      `--rpc-secret=${secret}`,
      `--stop-with-process=${process.pid}`,
      // sem seed: para o upload assim que termina
      '--seed-time=0',
      '--seed-ratio=0.0',
      // magnet → metadados → download real, retomável
      '--bt-save-metadata=true',
      '--follow-torrent=mem',
      '--continue=true',
      '--auto-save-interval=15',
      '--enable-dht=true',
      `--dht-file-path=${opts.dhtFile}`,
      '--enable-peer-exchange=true',
      '--bt-enable-lpd=true',
      '--bt-max-peers=128',
      // magnet sem tracker depende só do DHT (minutos); trackers públicos acham pares em segundos
      ...(trackers.length > 0 ? [`--bt-tracker=${trackers.join(',')}`] : []),
      '--max-concurrent-downloads=1',
      // pré-alocação rápida no NTFS (build MinGW) e cache de escrita
      '--file-allocation=falloc',
      '--disk-cache=64M',
      `--max-overall-download-limit=${opts.speedLimitKiB > 0 ? `${opts.speedLimitKiB}K` : '0'}`,
      '--summary-interval=0',
      '--console-log-level=warn',
      '--log-level=notice',
      `--log=${opts.logFile}`
    ]

    this.child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    this.child.stderr?.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000)
    })
    const exited = new Promise<never>((_, reject) => {
      this.child?.once('exit', (code) => reject(new Error(t().download.aria2Exited(code, stderr.trim()))))
    })
    this.child.once('exit', () => {
      this.child = null
      this.rpc?.close()
      this.rpc = null
    })

    const rpc = new Aria2Rpc(port, secret)
    await Promise.race([rpc.connect(), exited])
    this.rpc = rpc
    return rpc
  }

  /** Salva o arquivo de controle (.aria2) e encerra; mata o processo se não responder. */
  async stop(timeoutMs = 2500): Promise<void> {
    const child = this.child
    if (!child) return
    const done = new Promise<void>((r) => child.once('exit', () => r()))
    try {
      await this.rpc?.call('aria2.shutdown')
    } catch {
      // segue para o kill
    }
    const timer = setTimeout(() => child.kill(), timeoutMs)
    await done
    clearTimeout(timer)
  }

  /** Encerramento síncrono de emergência (ex.: app saindo sem esperar). */
  kill(): void {
    this.child?.kill()
  }
}
