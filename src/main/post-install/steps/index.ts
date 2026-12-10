import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { PostInstallStep } from '../pipeline'
import { parsePlan, resolveInGame, type InstallPlan, type StepSpec } from '../plan'
import { downloadAll } from './download'
import { extractArchive } from './extract'
import { downloadMagnet } from './magnet'

/** Transforma um passo do install.json em algo que o pipeline executa. */
export function buildStep(spec: StepSpec, binDir: string): PostInstallStep {
  return {
    id: spec.id,
    label: spec.label,
    async run(ctx, report) {
      const at = (p: string): string => resolveInGame(ctx.installDir, p)
      switch (spec.type) {
        case 'magnet':
          return downloadMagnet(spec.magnet, at(spec.to), report, ctx.signal)
        case 'download':
          return downloadAll(spec.urls, at(spec.to), report, ctx.signal)
        case 'extract':
          return extractArchive(binDir, at(spec.archive), at(spec.to), spec.flatten, report)
        case 'move': {
          const to = at(spec.to)
          await mkdir(dirname(to), { recursive: true })
          return rename(at(spec.from), to)
        }
        case 'delete':
          for (const p of spec.paths) await rm(at(p), { recursive: true, force: true })
      }
    }
  }
}

export function buildSteps(plan: InstallPlan, binDir: string): PostInstallStep[] {
  return plan.steps.map((s) => buildStep(s, binDir))
}

export { parsePlan }
