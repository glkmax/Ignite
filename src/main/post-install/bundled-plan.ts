/**
 * Plano incluído no build: se existir privado/plan.ts (pasta local, fora do repositório), ele fornece o
 * install.json quando não há um local. Sem a pasta, nada muda.
 */
import { app } from 'electron'

interface BundledModule {
  bundledPlan: () => string
}

const bundled = Object.values(import.meta.glob<BundledModule>('../../../privado/plan.ts', { eager: true }))[0] ?? null

let opened: { json: string; error: null } | { json: null; error: string } | null = null

export interface BundledPlanStatus {
  /** o build tem plano incluído */
  enabled: boolean
  /** o install.json, em JSON (o parsePlan lê daqui); null = sem plano ou não abriu */
  json: string | null
  /** por que não abriu */
  error: string | null
}

/** Abre uma vez só (o conteúdo não muda com o launcher aberto). */
export function bundledPlanStatus(): BundledPlanStatus {
  // testes (e2e com install.json próprio) nunca usam o plano incluído
  const off = !app.isPackaged && (process.env.LAUNCHER_INSTALL_FILE || process.env.LAUNCHER_NO_BUNDLED_PLAN === '1')
  if (!bundled || off) return { enabled: false, json: null, error: null }
  if (!opened) {
    try {
      opened = { json: bundled.bundledPlan(), error: null }
    } catch (err) {
      opened = { json: null, error: (err as Error).message }
    }
  }
  return { enabled: true, ...opened }
}
