/**
 * Ponta a ponta do "Já tenho o jogo" sem o executável e da pasta do jogo = pasta do torrent: o DownloadManager de
 * verdade (Electron simulado), um install.json com download → extrair (7-Zip do projeto) → mover → apagar, e os
 * extras servidos por um HTTP local. Confere onde o executável e os extras vão parar.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameConfig } from '../../shared/game.config'
import type { GameState } from '../../shared/ipc'

const paths = { userData: '', home: '' }
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) => (name === 'home' ? paths.home : paths.userData),
    getAppPath: () => process.cwd()
  }
}))

const { DownloadManager } = await import('./download-manager')
const { flushState } = await import('../state')

const EXE = 'game_scarlett_master.exe'
const HASH = 'ab'.repeat(20)
const sevenZip = join(process.cwd(), 'resources', 'bin', '7z.exe')
const canRun = process.platform === 'win32' && existsSync(sevenZip)

type Ben = number | string | Buffer | Ben[] | { [k: string]: Ben }
function encode(v: Ben): Buffer {
  if (typeof v === 'number') return Buffer.from(`i${v}e`)
  if (typeof v === 'string') return encode(Buffer.from(v))
  if (Buffer.isBuffer(v)) return Buffer.concat([Buffer.from(`${v.length}:`), v])
  if (Array.isArray(v)) return Buffer.concat([Buffer.from('l'), ...v.map(encode), Buffer.from('e')])
  return Buffer.concat([Buffer.from('d'), ...Object.keys(v).sort().flatMap((k) => [encode(k), encode(v[k])]), Buffer.from('e')])
}

/** Pasta como o aria2 deixa: <dir>\<infoHash>.torrent e <dir>\Jogo\ com os arquivos do jogo (sem o exe). */
function aria2Layout(dir: string): void {
  const data = Buffer.from('dados do jogo')
  mkdirSync(join(dir, 'Jogo'), { recursive: true })
  writeFileSync(join(dir, 'Jogo', 'data.rpf'), data)
  writeFileSync(
    join(dir, `${HASH}.torrent`),
    encode({ info: { name: 'Jogo', 'piece length': 16384, pieces: createHash('sha1').update(data).digest(), files: [{ length: data.length, path: ['data.rpf'] }] } })
  )
}

const config: GameConfig = {
  name: 'Teste',
  tagline: '',
  magnet: '',
  estimatedSize: 0,
  installFolderName: 'GameVI',
  executable: EXE,
  launchArgs: [],
  videoCredit: { label: () => '', url: null }
}

let server: Server
let root: string
let work: string

beforeAll(async () => {
  if (!canRun) return
  root = mkdtempSync(join(tmpdir(), 'game-folder-'))
  // extras: um zip com o executável, como o .rar do plano real
  writeFileSync(join(root, EXE), 'MZ executável de teste')
  const zip = spawnSync(sevenZip, ['a', join(root, 'extra.zip'), join(root, EXE)], { windowsHide: true })
  if (zip.status !== 0) throw new Error(`7z: ${zip.stderr}`)
  const body = readFileSync(join(root, 'extra.zip'))
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-length': body.length })
    res.end(body)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/extra.zip`
  writeFileSync(
    join(root, 'install.json'),
    JSON.stringify({
      steps: [
        { id: 'game', type: 'magnet', magnet: `magnet:?xt=urn:btih:${HASH}` },
        { id: 'extra', type: 'download', urls: [url], to: '{game}/_launcher_tmp' },
        { id: 'extract', type: 'extract', archive: '{game}/_launcher_tmp/extra.zip', to: '{game}/_launcher_tmp/extracted' },
        { id: 'move', type: 'move', from: `{game}/_launcher_tmp/extracted/${EXE}`, to: `{game}/${EXE}` },
        { id: 'cleanup', type: 'delete', paths: ['{game}/_launcher_tmp'] }
      ]
    })
  )
  process.env.LAUNCHER_INSTALL_FILE = join(root, 'install.json')
})

afterAll(async () => {
  if (!canRun) return
  delete process.env.LAUNCHER_INSTALL_FILE
  await new Promise((r) => server.close(r))
  rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  if (!canRun) return
  work = mkdtempSync(join(root, 'caso-'))
  paths.userData = join(work, 'userData')
  paths.home = work
  mkdirSync(paths.userData, { recursive: true })
})

// o estado é gravado em 300 ms: grava já, antes de o próximo caso trocar a pasta de dados
afterEach(() => flushState())

function makeManager(): { manager: InstanceType<typeof DownloadManager>; settled: () => Promise<GameState> } {
  let last: GameState | null = null
  const waiters: ((s: GameState) => void)[] = []
  const manager = new DownloadManager(config, {
    onState: (s) => {
      last = s
      if (s.phase === 'ready' || s.phase === 'error') waiters.splice(0).forEach((w) => w(s))
    },
    onProgress: () => undefined
  })
  const settled = (): Promise<GameState> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`não terminou; última fase: ${last?.phase} ${last?.error ?? ''}`)), 20_000)
      waiters.push((s) => {
        clearTimeout(timer)
        resolve(s)
      })
    })
  return { manager, settled }
}

describe.runIf(canRun)('pasta do jogo e "Já tenho o jogo" sem o executável', () => {
  it('pasta escolhida com os arquivos do jogo: extras e exe vão para ela', async () => {
    const game = join(work, 'MeuJogo')
    mkdirSync(game)
    writeFileSync(join(game, 'data.rpf'), 'dados')
    const { manager, settled } = makeManager()
    await manager.init()
    const done = settled()
    await manager.completeFromFolder(game)
    const s = await done

    expect(s.phase).toBe('ready')
    expect(manager.gameDir).toBe(game)
    expect(existsSync(join(game, EXE))).toBe(true)
    expect(existsSync(join(game, '_launcher_tmp'))).toBe(false)
    expect(s.verify.available).toBe(false)
  })

  it('pasta de cima, onde o aria2 baixou (<hash>.torrent + Jogo\\): extras e exe vão para Jogo\\', async () => {
    const chosen = join(work, 'GameVI')
    aria2Layout(chosen)
    const { manager, settled } = makeManager()
    await manager.init()
    const done = settled()
    await manager.completeFromFolder(chosen)
    const s = await done

    expect(s.phase).toBe('ready')
    expect(manager.gameDir).toBe(join(chosen, 'Jogo'))
    expect(s.installDir).toBe(join(chosen, 'Jogo'))
    expect(existsSync(join(chosen, 'Jogo', EXE))).toBe(true)
    expect(existsSync(join(chosen, EXE))).toBe(false)
    expect(existsSync(join(chosen, 'Jogo', '_launcher_tmp'))).toBe(false)
    // o .torrent veio junto: dá para verificar os arquivos
    expect(s.verify.available).toBe(true)
  })

  it('instalação antiga com os extras fora da pasta do torrent: roda os passos de novo dentro dela', async () => {
    const chosen = join(work, 'GameVI')
    aria2Layout(chosen)
    writeFileSync(join(chosen, EXE), 'exe antigo, fora do lugar')
    writeFileSync(
      join(paths.userData, 'launcher-state.json'),
      JSON.stringify({ installDir: chosen, infoHash: HASH, download: 'complete', stepsDone: ['extra', 'extract', 'move', 'cleanup'], adopted: false })
    )
    const { manager, settled } = makeManager()
    const done = settled()
    await manager.init()
    const s = await done

    expect(s.phase).toBe('ready')
    expect(manager.gameDir).toBe(join(chosen, 'Jogo'))
    expect(existsSync(join(chosen, 'Jogo', EXE))).toBe(true)
    expect(existsSync(join(chosen, 'Jogo', '_launcher_tmp'))).toBe(false)
  })
})
