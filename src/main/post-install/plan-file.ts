import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { t } from '../../shared/i18n'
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

/**
 * Por que o install.json não dá um magnet, para a tela dizer (em vez de só "não configurado"):
 * o arquivo não está onde o launcher procura, não abre (JSON ou formato inválido) ou o 1º passo
 * não tem magnet. null = tem magnet.
 */
export function planProblem(): string | null {
  const file = planFile()
  if (!existsSync(file)) return t().download.planMissing(file)
  try {
    const plan = loadPlan()
    return plan.magnet ? null : t().download.planNoMagnet(file)
  } catch (err) {
    // o erro do parsePlan já começa com "install.json: " e o caminho vem antes
    return t().download.planUnreadable(file, (err as Error).message.replace(/^install\.json:\s*/, ''))
  }
}

export function peekSteps(): PostInstallStep[] {
  return buildSteps(peekPlan(), binDir())
}
