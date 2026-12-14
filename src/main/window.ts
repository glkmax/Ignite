import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import { lockNavigation } from './security'
import { initialWindowSize } from './window-size'
import { t } from '../shared/i18n'

/** Cor de fundo da janela = --bg do tema, para não piscar branco antes do primeiro quadro. */
const WINDOW_BG = '#1f0034' // = --fundo (tokens.css): sem flash de outra cor ao abrir

export function createMainWindow(): BrowserWindow {
  const devUrl = process.env['ELECTRON_RENDERER_URL']

  // abre maior em Full HD (o layout aperta em 1280x720), mas sem passar da tela onde o mouse está
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const size = initialWindowSize(area)
  const win = new BrowserWindow({
    ...size,
    x: Math.round(area.x + (area.width - size.width) / 2),
    y: Math.round(area.y + (area.height - size.height) / 2),
    minWidth: 1024,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: WINDOW_BG,
    title: t().portsConfig.main.windowTitle,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      // o vídeo pausa sozinho quando minimiza; throttling ajuda a CPU em segundo plano
      backgroundThrottling: true
    }
  })

  lockNavigation(win, devUrl)
  win.once('ready-to-show', () => win.show())

  if (devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}
