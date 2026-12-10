import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { parsePlan, type InstallPlan } from './plan'
import { buildSteps } from './steps'
import type { PostInstallStep } from './pipeline'

/** install.json: em produção fica em resources/game (editável depois de instalado). */
export function planFile(): string {
  if (!app.isPackaged && process.env.LAUNCHER_INSTALL_FILE) return process.env.LAUNCHER_INSTALL_FILE
  return app.isPackaged
    ? join(process.resourcesPath, 'game', 'install.json')
    : join(app.getAppPath(), 'resources', 'game', 'install.json')
}

export function binDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')
}

/** Relê o arquivo a cada chamada: editar o JSON vale na próxima instalação, sem reabrir o launcher. */
export function loadPlan(): InstallPlan {
  return parsePlan(readFileSync(planFile(), 'utf8'))
}

/** Passos para a UI/pipeline; arquivo ausente ou inválido vira erro legível. */
export function loadSteps(): PostInstallStep[] {
  return buildSteps(loadPlan(), binDir())
}

let cache: { mtime: number; plan: InstallPlan } | null = null

/** Plano para leituras frequentes (estado, magnet): só relê quando o arquivo muda. Inválido = plano vazio. */
export function peekPlan(): InstallPlan {
  try {
    const mtime = statSync(planFile()).mtimeMs
    if (!cache || cache.mtime !== mtime) cache = { mtime, plan: loadPlan() }
    return cache.plan
  } catch {
    return { magnet: '', magnetLabel: '', steps: [] }
  }
}

export function peekSteps(): PostInstallStep[] {
  return buildSteps(peekPlan(), binDir())
}
