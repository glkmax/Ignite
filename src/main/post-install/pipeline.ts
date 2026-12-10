import type { StepInfo } from '../../shared/ipc'

export interface StepContext {
  installDir: string
  gameName: string
  /** cancelar: o passo em andamento para e o pipeline sai sem erro */
  signal?: AbortSignal
}

export interface PostInstallStep {
  id: string
  label: string
  /** report(0..1) atualiza a barra do passo; lançar erro interrompe o pipeline */
  run(ctx: StepContext, report: (fraction: number, searching?: boolean) => void): Promise<void>
}

/**
 * Roda os passos em ordem, pulando os que já foram concluídos em execuções anteriores.
 * O estado de cada passo é devolvido por onUpdate para a UI.
 */
export async function runPipeline(
  steps: PostInstallStep[],
  ctx: StepContext,
  done: ReadonlySet<string>,
  onUpdate: (steps: StepInfo[]) => void,
  onStepDone: (id: string) => void
): Promise<void> {
  const info: StepInfo[] = steps.map((s) => ({
    id: s.id,
    label: s.label,
    status: done.has(s.id) ? 'done' : 'pending'
  }))
  onUpdate(info.map((i) => ({ ...i })))

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if (done.has(step.id)) continue
    ctx.signal?.throwIfAborted()
    info[i] = { ...info[i], status: 'running', fraction: 0 }
    onUpdate(info.map((x) => ({ ...x })))
    let last = 0
    try {
      await step.run(ctx, (fraction, searching = false) => {
        // throttle: só repassa mudanças de pelo menos 1% (ou de "procurando" para baixando)
        const changed = (info[i].searching ?? false) !== searching
        if (!changed && Math.abs(fraction - last) < 0.01 && fraction < 1) return
        last = fraction
        info[i] = { ...info[i], fraction, searching: searching || undefined }
        onUpdate(info.map((x) => ({ ...x })))
      })
    } catch (err) {
      if (ctx.signal?.aborted) throw err
      info[i] = { ...info[i], status: 'error' }
      onUpdate(info.map((x) => ({ ...x })))
      throw new Error(`${step.label}: ${(err as Error).message}`)
    }
    info[i] = { ...info[i], status: 'done', fraction: 1 }
    onStepDone(step.id)
    onUpdate(info.map((x) => ({ ...x })))
  }
}
