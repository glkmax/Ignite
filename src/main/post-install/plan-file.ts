import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { t } from '../../shared/i18n'
import { bundledPlanStatus } from './bundled-plan'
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

/**
 * install.json local vale mais; sem ele, o plano incluído no build (bundled-plan.ts).
 * Relê o arquivo a cada chamada: editar o JSON vale na próxima instalação, sem reabrir o launcher.
 */
export function loadPlan(): InstallPlan {
  const file = planFile()
  if (existsSync(file)) return parsePlan(readFileSync(file, 'utf8'))
  const bundled = bundledPlanStatus()
  if (bundled.json !== null) return parsePlan(bundled.json)
  throw new Error(bundled.error ? t().download.planBundledBroken(bundled.error) : t().download.planMissing(file))
}

/** Há de onde ler o plano (install.json local ou plano incluído que abre)? */
export function planAvailable(): boolean {
  return existsSync(planFile()) || bundledPlanStatus().json !== null
}

/** Passos para a UI/pipeline; arquivo ausente ou inválido vira erro legível. */
export function loadSteps(): PostInstallStep[] {
  return buildSteps(loadPlan(), binDir())
}

let cache: { key: string; plan: InstallPlan } | null = null

/** Plano para leituras frequentes (estado, magnet): só relê quando a fonte muda. Inválido = plano vazio. */
export function peekPlan(): InstallPlan {
  try {
    const file = planFile()
    const key = existsSync(file) ? `file:${statSync(file).mtimeMs}` : 'bundled'
    if (!cache || cache.key !== key) cache = { key, plan: loadPlan() }
    return cache.plan
  } catch {
    return { magnet: '', magnetLabel: '', steps: [] }
  }
}

/**
 * Por que não há magnet, para a tela dizer (em vez de só "não configurado"): sem install.json e sem plano
 * incluído (ou incluído que não abre), install.json que não abre (JSON ou formato inválido) ou 1º passo sem
 * magnet. null = tem magnet.
 */
export function planProblem(): string | null {
  const file = planFile()
  const local = existsSync(file)
  const bundled = bundledPlanStatus()
  if (!local && bundled.json === null) {
    return bundled.error ? t().download.planBundledBroken(bundled.error) : t().download.planMissing(file)
  }
  const source = local ? file : t().download.planBundledName
  try {
    const plan = loadPlan()
    return plan.magnet ? null : t().download.planNoMagnet(source)
  } catch (err) {
    // o erro do parsePlan já começa com "install.json: " e o caminho vem antes
    return t().download.planUnreadable(source, (err as Error).message.replace(/^install\.json:\s*/, ''))
  }
}

export function peekSteps(): PostInstallStep[] {
  return buildSteps(peekPlan(), binDir())
}
