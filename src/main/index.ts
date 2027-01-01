import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app, dialog, ipcMain, powerSaveBlocker, shell, type BrowserWindow } from 'electron'
import { gameConfig } from '../shared/game.config'
import type { EventChannel, EventMap, GameState, InvokeChannel, InvokeMap, LauncherState, Result } from '../shared/ipc'
import { DownloadManager } from './download/download-manager'
import { detectGpu } from './providers/gpu'
import { PortwatchService } from './portwatch/service'
import { ServersService } from './servers/service'
import { ProviderManager } from './providers/provider-manager'
import { applyContentSecurityPolicy, ensureSingleInstance } from './security'
import { createMainWindow } from './window'
import { useLauncherDataDir } from './data-dir'
import { initLocale, localeState, setLocalePref } from './locale'
import { diskSpace } from './disk'
import { getPrefs, initPrefs, setPrefs } from './prefs'
import { isLocalePref, t } from '../shared/i18n'
import { SelfUpdater } from './self-update/updater'

const APP_ID = 'com.glkmax.ignite'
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
    case 'verifying':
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
  const busy = state.phase === 'downloading' || state.phase === 'resolving' || state.phase === 'postInstall' || state.phase === 'verifying'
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
    if (!win || event.sender !== win.webContents) return { ok: false, error: t().portsConfig.main.unauthorizedOrigin }
    try {
      return { ok: true, data: await fn(...(args as InvokeMap[C]['args'])) }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
}

async function boot(): Promise<void> {
  applyContentSecurityPolicy(isDev)
  initLocale()
  initPrefs()

  // decided once: ticking "don't show again" must not close the popup that is open
  const supportPopup = process.env.LAUNCHER_NO_SUPPORT_POPUP !== '1' && getPrefs().supportHiddenIn !== app.getVersion()

  // o jogo e os providers têm gerenciadores próprios; o renderer recebe um estado só
  const fullState = (game: GameState = manager.getState()): LauncherState => ({
    ...game,
    providers: providers.getState(),
    ...localeState(),
    appUpdate: updater.getState(),
    supportPopup,
    closeOnPlay: getPrefs().closeOnPlay,
    forceAddons: getPrefs().forceAddons
  })
  // o próprio launcher: confere as releases do GitHub e troca os arquivos ao reiniciar
  const updater: SelfUpdater = new SelfUpdater(
    () => send('state:changed', fullState()),
    () => {
      // ao abrir: só reinicia sozinho se não cortar nada no meio (o download do jogo voltaria pausado)
      const phase = manager.phaseNow
      if (updateBusy() || phase === 'downloading' || phase === 'resolving') return false
      // janela minimizada: o jogador já abriu o jogo
      if (win && !win.isDestroyed() && win.isMinimized()) return false
      if (!updater.apply(true)) return false
      app.quit()
      return true
    }
  )
  // instalando port ou rodando os passos do jogo: trocar os arquivos agora deixaria isso pela metade
  const updateBusy = (): boolean => manager.phaseNow === 'postInstall' || providers.getState().list.some((p) => p.task)
  const manager: DownloadManager = new DownloadManager(gameConfig, {
    onState: (state) => {
      send('state:changed', fullState(state))
      reflectInOS(state)
      if (state.phase === 'ready') void providers.installQueued()
    },
    onProgress: (progress) => {
      send('download:progress', progress)
      const phase = manager.getState().phase
      if (win && !win.isDestroyed() && (phase === 'downloading' || phase === 'paused' || phase === 'verifying')) {
        win.setProgressBar(Math.max(progress.fraction, 0.001), { mode: phase === 'paused' ? 'paused' : 'normal' })
      }
    }
  })

  const providers: ProviderManager = new ProviderManager({
    gameDir: () => manager.gameDir,
    gameExe: () => join(manager.gameDir, gameConfig.executable),
    gameReady: () => manager.phaseNow === 'ready',
    forceAddons: () => getPrefs().forceAddons,
    onChange: () => send('state:changed', fullState())
  })
  // estatísticas do PortWatch (FPS com a placa deste PC, % na corrida, port recomendado)
  const portwatch = new PortwatchService(
    (data, pc) => providers.setPortwatch(data, pc),
    (data) => providers.setActivity(data)
  )

  // public servers of the multiplayer mods, asked for only by the Servers screen
  const servers = new ServersService()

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
      title: t().portsConfig.main.portsDirTitle,
      buttonLabel: t().portsConfig.main.useThisFolder,
      defaultPath: suggested,
      properties: ['openDirectory', 'createDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return providers.setPortsDir(r.filePaths[0])
  }

  const str = (v: unknown, what: string): string => {
    if (typeof v !== 'string' || !v) throw new Error(t().portsConfig.main.invalidArg(what))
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
      title: t().portsConfig.main.installDirTitle,
      buttonLabel: t().portsConfig.main.installHere,
      nameFieldLabel: t().portsConfig.main.gameFolderField,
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
    if (typeof kib !== 'number' || !Number.isFinite(kib) || kib < 0) throw new Error(t().portsConfig.main.invalidLimit)
    return manager.setSpeedLimit(kib)
  })
  handle('download:disk', async () => {
    const space = await diskSpace(manager.installDir)
    return space && { dir: manager.installDir, ...space }
  })
  handle('game:play', async (option) => {
    if (option !== undefined && (!Number.isInteger(option) || option < 0 || option > 20)) throw new Error(t().portsConfig.main.invalidOption)
    // com providers configurados, joga pelo script do provider escolhido; sem eles, abre o exe do jogo
    if (providers.hasProviders) {
      // erro aparece na linha do provider (estado), sem aviso duplicado
      const ok = await providers.play(option ?? 0).then(
        () => true,
        () => false
      )
      if (!ok) return
    } else manager.play()
    // o port/jogo é aberto destacado: fechar o Ignite não o derruba
    if (getPrefs().closeOnPlay) app.quit()
    else win?.minimize()
  })
  handle('provider:select', (id) => providers.select(str(id, 'provider')))
  handle('provider:queue', async (id) => {
    // asked now: when the game finishes there may be nobody at the PC to answer
    if (id !== null && providers.needsPortsDir && !(await askPortsDir())) return
    providers.queue(id === null ? null : str(id, 'provider'))
  })
  handle('provider:install', async (id, tag) => {
    if (tag !== null && typeof tag !== 'string') throw new Error(t().portsConfig.main.invalidVersion)
    if (providers.needsPortsDir && !(await askPortsDir())) return
    // o erro fica no próprio provider (estado); não duplica no aviso geral
    await providers.install(str(id, 'provider'), tag).catch(() => undefined)
  })
  handle('provider:cancel', (id) => providers.cancel(str(id, 'provider')))
  handle('provider:uninstall', (id) => providers.uninstall(str(id, 'provider')).catch(() => undefined))
  // o erro fica no port (estado), como no instalar
  handle('optiscaler:install', (id) => providers.installOptiScaler(str(id, 'provider')).catch(() => undefined))
  handle('optiscaler:remove', (id) => providers.removeOptiScaler(str(id, 'provider')).catch(() => undefined))
  handle('provider:openFolder', async (id) => {
    const err = await shell.openPath(providers.folderOf(str(id, 'provider')))
    if (err) throw new Error(err)
  })
  handle('provider:check', () => {
    if (process.env.LAUNCHER_NO_PORTWATCH !== '1') void portwatch.load()
    return providers.checkUpdates()
  })
  handle('provider:watch', (on) => providers.watch(on === true))
  handle('provider:setPrerelease', (show) => providers.setPrerelease(show === true))
  handle('shell:openLink', async (raw) => {
    const url = new URL(str(raw, 'link'))
    if (url.protocol !== 'https:') throw new Error(t().portsConfig.main.httpsOnly)
    await shell.openExternal(url.toString())
  })
  handle('provider:notes', (id) => providers.notes(str(id, 'provider')))
  handle('provider:openPage', async (id, tag) => {
    if (tag !== null && typeof tag !== 'string') throw new Error(t().portsConfig.main.invalidVersion)
    const pid = str(id, 'provider')
    const url = new URL(providers.pageUrl(pid, tag))
    // só abre o servidor do port (GitHub ou o do providers.json): o endereço vem da API, não do renderer
    if (url.protocol !== 'https:' || url.origin !== providers.originOf(pid)) throw new Error(t().portsConfig.main.pageOutsideServer)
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
    throw new Error(t().portsConfig.main.invalidSavesSource)
  })
  handle('saves:importFolder', async (id) => {
    const pid = str(id, 'provider')
    if (!win) return null
    const game = manager.gameDir
    const r = await dialog.showOpenDialog(win, {
      title: t().portsConfig.main.importSavesTitle,
      buttonLabel: t().portsConfig.main.importSavesButton,
      // ports soltos costumam ficar ao lado do jogo (ex.: D:\GTA6\Clancy-1.6.2)
      defaultPath: game ? dirname(game) : undefined,
      properties: ['openDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return providers.restoreFromFolder(pid, r.filePaths[0])
  })
  handle('saves:deleteCopy', (key) => providers.deleteSaveCopy(str(key, t().portsConfig.main.argCopy)))
  handle('saves:openCopies', async () => {
    await mkdir(providers.saves.folder, { recursive: true })
    const err = await shell.openPath(providers.saves.folder)
    if (err) throw new Error(err)
  })
  handle('graphics:overview', (id) => providers.graphicsOverview(str(id, 'provider')))
  handle('port:icon', (id) => providers.iconOf(str(id, 'provider')))
  handle('graphics:set', (id, key, value) =>
    providers.setGraphic(str(id, 'provider'), str(key, t().portsConfig.main.argOption), str(value, t().portsConfig.main.argValue))
  )
  handle('graphics:saveProfile', (id) => providers.saveGraphicsProfile(str(id, 'provider')))
  handle('graphics:applyProfile', (id) => providers.applyGraphicsProfile(str(id, 'provider')))
  handle('graphics:setAuto', (on) => providers.setGraphicsAuto(on === true))
  handle('graphics:openFile', async (id) => {
    const err = await shell.openPath(await providers.graphicsFilePath(str(id, 'provider')))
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
      title: t().portsConfig.main.locateTitle(exe),
      buttonLabel: t().portsConfig.main.useThisFolder,
      defaultPath: manager.defaultInstallParent,
      properties: ['openDirectory', 'dontAddToRecent']
    })
    if (r.canceled || !r.filePaths[0]) return null
    const dir = await manager.findGameFolder(r.filePaths[0])
    if (dir) {
      await manager.adoptExisting(dir)
      return dir
    }
    // sem o executável: baixa só o que falta (passos pós-download) nessa pasta, sem baixar o jogo
    await manager.completeFromFolder(r.filePaths[0])
    return r.filePaths[0]
  })
  handle('game:forget', () => manager.forget())
  handle('game:verify', () => manager.verify())
  handle('game:verifyCancel', () => manager.verifyCancel())
  handle('game:repair', () => manager.repair())
  handle('game:openFolder', async () => {
    await mkdir(manager.gameDir, { recursive: true })
    const err = await shell.openPath(manager.gameDir)
    if (err) throw new Error(err)
  })
  handle('window:minimize', () => win?.minimize())
  handle('window:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()))
  handle('window:close', () => win?.close())
  handle('settings:setCloseOnPlay', (on) => {
    if (typeof on !== 'boolean') throw new Error('invalid option')
    setPrefs({ closeOnPlay: on })
    send('state:changed', fullState())
  })
  handle('settings:setForceAddons', (on) => {
    if (typeof on !== 'boolean') throw new Error('invalid option')
    setPrefs({ forceAddons: on })
    send('state:changed', fullState())
  })
  handle('settings:setLocale', async (pref) => {
    if (!isLocalePref(pref)) throw new Error('invalid language')
    setLocalePref(pref)
    await providers.reloadConfig()
    send('state:changed', fullState())
  })

  handle('settings:setSupportHidden', (hidden) => {
    setPrefs({ supportHiddenIn: hidden === true ? app.getVersion() : undefined })
  })

  handle('servers:list', (refresh) => servers.list(refresh === true))
  handle('servers:join', async (id) => {
    await servers.join(str(id, 'server'))
    // the mod opens the game: step aside, as when playing
    if (getPrefs().closeOnPlay) app.quit()
    else win?.minimize()
  })
  handle('servers:openPage', (mod, page) => servers.openPage(str(mod, 'mod'), page === 'download' ? 'download' : 'site'))

  handle('update:check', () => updater.check())
  handle('update:apply', () => {
    if (updateBusy()) throw new Error(t().update.busy)
    if (updater.apply(true)) app.quit()
  })
  handle('update:openPage', async () => {
    const url = new URL(updater.page)
    if (url.protocol !== 'https:' || url.hostname !== 'github.com') throw new Error(t().portsConfig.main.httpsOnly)
    await shell.openExternal(url.toString())
  })

  handle('shell:openCredit', async () => {
    if (gameConfig.videoCredit.url) await shell.openExternal(gameConfig.videoCredit.url)
  })

  win = createMainWindow()
  win.on('closed', () => {
    win = null
  })
  // jogando, a janela fica minimizada: sem verificação automática de versões até ela voltar
  // Sair de vista para na hora. Voltar só vale confirmado: logo depois do 'minimize' o Windows às vezes
  // manda um 'show' (ou 'restore') falso, e a verificação voltava com o jogo aberto. Então espera um
  // pouco e confere o estado real da janela antes de religar.
  let confirm: NodeJS.Timeout | null = null
  const away = (): void => {
    if (confirm) clearTimeout(confirm)
    confirm = null
    providers.setWindowShown(false)
  }
  const back = (): void => {
    if (confirm) clearTimeout(confirm)
    confirm = setTimeout(() => {
      confirm = null
      if (win && !win.isDestroyed()) providers.setWindowShown(win.isVisible() && !win.isMinimized())
    }, 300)
  }
  win.on('minimize', away)
  win.on('hide', away)
  win.on('restore', back)
  win.on('show', back)

  // confere a versão do launcher já: se houver nova, baixa enquanto o resto carrega e reinicia sozinho
  updater.init()

  // estado inicial só depois da janela existir (para a barra de tarefas refletir)
  await manager.init()
  providers.setGpu(await detectGpu(() => app.getGPUInfo('basic') as Promise<{ gpuDevice?: { vendorId?: number }[] }>))
  await providers.init()
  void providers.installQueued()
  if (process.env.LAUNCHER_NO_PORTWATCH !== '1') portwatch.start()

  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting) return
    event.preventDefault()
    quitting = true
    // versão nova baixada e o jogador fechou: troca os arquivos agora (sem reabrir)
    if (updater.isReady) updater.apply(false)
    updater.dispose()
    providers.dispose()
    void manager.shutdown().finally(() => app.quit())
  })
  app.on('window-all-closed', () => app.quit())
}
