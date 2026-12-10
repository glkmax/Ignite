import { accessSync, constants, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'

/**
 * Guarda tudo (launcher-state.json, providers-*.json, caches do Electron, logs) em <launcher>\data,
 * ao lado do executável (em dev, na raiz do projeto). Precisa rodar antes do app ficar pronto.
 * Se a pasta não for gravável (ex.: pasta do launcher somente leitura), usa o padrão do Windows.
 * Testes podem fixar outra pasta com --user-data-dir, que vale mais.
 */
/** Pasta do launcher: onde está o executável (em dev, a raiz do projeto). */
export function launcherDir(): string {
  if (!app.isPackaged) return app.getAppPath()
  // portable do electron-builder extrai para a pasta temporária e informa a original aqui
  return process.env.PORTABLE_EXECUTABLE_DIR || dirname(process.execPath)
}

export function useLauncherDataDir(): void {
  if (app.commandLine.hasSwitch('user-data-dir')) return
  const dir = join(launcherDir(), 'data')
  try {
    mkdirSync(dir, { recursive: true })
    accessSync(dir, constants.W_OK)
    app.setPath('userData', dir)
    app.setPath('sessionData', dir)
  } catch {
    // fica com %APPDATA%\<nome>
  }
}
