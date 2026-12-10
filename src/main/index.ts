import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app, dialog, ipcMain, powerSaveBlocker, shell, type BrowserWindow } from 'electron'
import { gameConfig } from '../shared/game.config'
import type { EventChannel, EventMap, GameState, InvokeChannel, InvokeMap, LauncherState, Result } from '../shared/ipc'
import { DownloadManager } from './download/download-manager'
import { detectGpu } from './providers/gpu'
import { ProviderManager } from './providers/provider-manager'
import { applyContentSecurityPolicy, ensureSingleInstance } from './security'
import { createMainWindow } from './window'
import { useLauncherDataDir } from './data-dir'

const APP_ID = 'br.com.launcher.projetoaurora'
const isDev = !app.isPackaged

useLauncherDataDir()

let win: BrowserWindow | null = null
let blockerId: number | null = null

if (ensureSingleInstance(() => win)) {
  app.setAppUserModelId(APP_ID)
  void app.whenReady().then(boot)
}

function send<C extends EventChannel>(channel: C, payload: EventMap[C]): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** Barra de progresso na barra de tarefas + impedir suspensão enquanto baixa. */
function reflectInOS(state: GameState): void {
  if (!win || win.isDestroyed()) return
  const p = state.progress?.fraction ?? 0
  switch (state.phase) {
    case 'downloading':
      win.setProgressBar(Math.max(p, 0.001), { mode: 'normal' })
      break
    case 'resolving':
      win.setProgressBar(2, { mode: 'indeterminate' }) // >1 = indeterminado
      break
    case 'paused':
      win.setProgressBar(Math.max(p, 0.001), { mode: 'paused' })
      break
    case 'error':
      win.setProgressBar(Math.max(p, 0.001), { mode: 'error' })
      break
    default:
      win.setProgressBar(-1)
  }
  const busy = state.phase === 'downloading' || state.phase === 'resolving' || state.phase === 'postInstall'
  if (busy && blockerId === null) blockerId = powerSaveBlocker.start('prevent-app-suspension')
  if (!busy && blockerId !== null) {
    powerSaveBlocker.stop(blockerId)
    blockerId = null
  }
}

type Handler<C extends InvokeChannel> = (...args: InvokeMap[C]['args']) => Promise<InvokeMap[C]['ret']> | InvokeMap[C]['ret']

function handle<C extends InvokeChannel>(channel: C, fn: Handler<C>): void {
  ipcMain.handle(channel, async (event, ...args): Promise<Result<InvokeMap[C]['ret']>> => {
    // só aceita chamadas da nossa janela
    if (!win || event.sender !== win.webContents) return { ok: false, error: 'origem não autorizada' }
    try {
      return { ok: true, data: await fn(...(args as InvokeMap[C]['args'])) }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
}

async function boot(): Promise<void> {
  applyContentSecurityPolicy(isDev)

  // o jogo e os providers têm gerenciadores próprios; o renderer recebe um estado só
  const fullState = (game: GameState = manager.getState()): LauncherState => ({ ...game, providers: providers.getState() })
  const manager: DownloadManager = new DownloadManager(gameConfig, {
    onState: (state) => {
      send('state:changed', fullState(state))
      reflectInOS(state)
    },
    onProgress: (progress) => {
      send('download:progress', progress)
      const phase = manager.getState().phase
      if (win && !win.isDestroyed() && (phase === 'downloading' || phase === 'paused')) {
        win.setProgressBar(Math.max(progress.fraction, 0.001), { mode: phase === 'paused' ? 'paused' : 'normal' })
      }
    }
  })

  const providers: ProviderManager = new ProviderManager({
    gameDir: () => manager.installDir,
    gameExe: () => join(manager.installDir, gameConfig.executable),
    gameReady: () => manager.phaseNow === 'ready',
    onChange: () => send('state:changed', fullState())
  })

  /**
   * Pasta dos ports: seletor de pasta do Windows (não o "Salvar como", que mostra tipo de arquivo e
   * pergunta se quer substituir uma pasta que já existe). Abre já dentro da sugestão (a pasta
   * "ports" ao lado do launcher, criada antes para isso): no caso comum basta "Selecionar pasta".
   * Cada port fica numa subpasta com o nome dele.
   */
  async function askPortsDir(): Promise<string | null> {
    if (!win) return null
    const suggested = providers.portsDir
    await mkdir(suggested, { recursive: true }).catch(() => undefined)
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolha a pasta dos ports (cada port fica numa subpasta dela)',
      buttonLabel: 'Usar esta pasta',
      defaultPath: suggested,
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return providers.setPortsDir(r.filePaths[0])
  }

  const str = (v: unknown, what: string): string => {
    if (typeof v !== 'string' || !v) throw new Error(`${what} inválido`)
    return v
  }

  /**
   * Pergunta onde instalar. Usa a janela "Salvar como" porque ela deixa o nome da pasta
   * editável: abre sugerindo ...\Games\GameVI e o jogador pode trocar local e nome.
   * Devolve a pasta final ou null se cancelou.
   */
  async function askInstallDir(): Promise<string | null> {
    if (!win) return null
    const r = await dialog.showSaveDialog(win, {
      title: 'Onde instalar o jogo?',
      buttonLabel: 'Instalar aqui',
      nameFieldLabel: 'Pasta do jogo',
      defaultPath: manager.installDir,
      properties: ['createDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePath) return null
    return manager.setInstallDir(r.filePath)
  }

  handle('state:get', () => fullState())
  handle('download:start', async () => {
    // Instalar: primeiro pergunta a pasta; o download só começa depois da escolha
    if (manager.phaseNow === 'idle' && !manager.presetInstallDir) {
      const dir = await askInstallDir()
      if (!dir) return
    }
    await manager.start()
  })
  handle('download:pause', () => manager.pause())
  handle('download:resume', () => manager.resume())
  handle('download:cancel', () => manager.cancel())
  handle('download:chooseDir', () => askInstallDir())
  handle('download:setSpeedLimit', (kib) => {
    if (typeof kib !== 'number' || !Number.isFinite(kib) || kib < 0) throw new Error('limite inválido')
    return manager.setSpeedLimit(kib)
  })
  handle('game:play', async (option) => {
    if (option !== undefined && (!Number.isInteger(option) || option < 0 || option > 20)) throw new Error('opção inválida')
    // com providers configurados, joga pelo script do provider escolhido; sem eles, abre o exe do jogo
    if (providers.hasProviders) {
      // erro aparece na linha do provider (estado), sem aviso duplicado
      const ok = await providers.play(option ?? 0).then(
        () => true,
        () => false
      )
      if (!ok) return
    } else manager.play()
    win?.minimize()
  })
  handle('provider:select', (id) => providers.select(str(id, 'provider')))
  handle('provider:install', async (id, tag) => {
    if (tag !== null && typeof tag !== 'string') throw new Error('versão inválida')
    if (providers.needsPortsDir && !(await askPortsDir())) return
    // o erro fica no próprio provider (estado); não duplica no aviso geral
    await providers.install(str(id, 'provider'), tag).catch(() => undefined)
  })
  handle('provider:cancel', (id) => providers.cancel(str(id, 'provider')))
  handle('provider:uninstall', (id) => providers.uninstall(str(id, 'provider')).catch(() => undefined))
  handle('provider:openFolder', async (id) => {
    const err = await shell.openPath(providers.folderOf(str(id, 'provider')))
    if (err) throw new Error(err)
  })
  handle('provider:check', () => providers.checkUpdates())
  handle('provider:setPrerelease', (show) => providers.setPrerelease(show === true))
  handle('shell:openLink', async (raw) => {
    const url = new URL(str(raw, 'link'))
    if (url.protocol !== 'https:') throw new Error('Só links https abrem fora do launcher.')
    await shell.openExternal(url.toString())
  })
  handle('provider:notes', (id) => providers.notes(str(id, 'provider')))
  handle('provider:openPage', async (id, tag) => {
    if (tag !== null && typeof tag !== 'string') throw new Error('versão inválida')
    const url = new URL(providers.pageUrl(str(id, 'provider'), tag))
    // só abre o GitHub: o endereço vem da API, não do renderer
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') throw new Error('Endereço fora do GitHub recusado.')
    await shell.openExternal(url.toString())
  })
  handle('saves:overview', (id) => providers.savesOverview(str(id, 'provider')))
  handle('saves:open', async (id) => {
    const err = await shell.openPath(await providers.savesFolder(str(id, 'provider')))
    if (err) throw new Error(err)
  })
  handle('saves:backup', (id) => providers.backupSaves(str(id, 'provider')))
  handle('saves:restore', (id, from) => {
    const f = from as unknown as Record<string, unknown> | null
    if (f && typeof f.port === 'string') return providers.restoreSaves(str(id, 'provider'), { port: f.port })
    if (f && typeof f.copy === 'string') return providers.restoreSaves(str(id, 'provider'), { copy: f.copy })
    throw new Error('origem dos saves inválida')
  })
  handle('saves:importFolder', async (id) => {
    const pid = str(id, 'provider')
    if (!win) return null
    const game = manager.installDir
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolha a pasta do port de onde vêm os saves (ou a própria pasta de saves)',
      buttonLabel: 'Trazer saves desta pasta',
      // ports soltos costumam ficar ao lado do jogo (ex.: D:\GTA6\Clancy-1.6.2)
      defaultPath: game ? dirname(game) : undefined,
      properties: ['openDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return providers.restoreFromFolder(pid, r.filePaths[0])
  })
  handle('saves:deleteCopy', (key) => providers.deleteSaveCopy(str(key, 'cópia')))
  handle('saves:openCopies', async () => {
    await mkdir(providers.saves.folder, { recursive: true })
    const err = await shell.openPath(providers.saves.folder)
    if (err) throw new Error(err)
  })
  handle('ports:chooseDir', () => askPortsDir())
  handle('ports:openDir', async () => {
    await mkdir(providers.portsDir, { recursive: true })
    const err = await shell.openPath(providers.portsDir)
    if (err) throw new Error(err)
  })
  handle('game:locate', async () => {
    if (!win) return null
    const exe = manager.getState().executableName
    const r = await dialog.showOpenDialog(win, {
      title: `Onde está o ${exe}?`,
      buttonLabel: 'Usar esta pasta',
      defaultPath: manager.defaultInstallParent,
      properties: ['openDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    const dir = await manager.findGameFolder(r.filePaths[0])
    if (!dir) throw new Error(`Não achei o ${exe} nessa pasta. Escolha a pasta onde ele está.`)
    await manager.adoptExisting(dir)
    return dir
  })
  handle('game:forget', () => manager.forget())
  handle('game:openFolder', async () => {
    await mkdir(manager.installDir, { recursive: true })
    const err = await shell.openPath(manager.installDir)
    if (err) throw new Error(err)
  })
  handle('window:minimize', () => win?.minimize())
  handle('window:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()))
  handle('window:close', () => win?.close())
  handle('shell:openCredit', async () => {
    if (gameConfig.videoCredit.url) await shell.openExternal(gameConfig.videoCredit.url)
  })

  win = createMainWindow()
  win.on('closed', () => {
    win = null
  })

  // estado inicial só depois da janela existir (para a barra de tarefas refletir)
  await manager.init()
  providers.setGpu(await detectGpu(() => app.getGPUInfo('basic') as Promise<{ gpuDevice?: { vendorId?: number }[] }>))
  await providers.init()

  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting) return
    event.preventDefault()
    quitting = true
    providers.dispose()
    void manager.shutdown().finally(() => app.quit())
  })
  app.on('window-all-closed', () => app.quit())
}
