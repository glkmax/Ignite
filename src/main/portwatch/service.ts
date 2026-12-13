/**
 * Mantém os dados do PortWatch e do actiVIty em dia: lê as peças do PC uma vez, baixa os dados ao abrir, a cada
 * 30 min e quando o jogador manda verificar (no máximo a cada 5 min). Sem rede, a tela só não mostra as
 * estatísticas; um site fora do ar não segura o outro.
 */
import { app } from 'electron'
import { ACTIVITY, fetchActivity, type ActivityData } from './activity'
import { detectPc } from './pc'
import { fetchPortwatch, PORTWATCH, type PcSpecs, type PortwatchData } from './portwatch'

const trim = (url: string | undefined): string | undefined => url?.replace(/\/+$/, '') || undefined

/** LAUNCHER_PORTWATCH: outro endereço (servidor falso dos testes E2E); só fora do pacote. */
function base(): string {
  return (!app.isPackaged ? trim(process.env.LAUNCHER_PORTWATCH) : undefined) ?? PORTWATCH
}

/** LAUNCHER_ACTIVITY: outro endereço; sem ele, com LAUNCHER_PORTWATCH, o mesmo servidor falso (testes sem rede). */
function activityBase(): string {
  if (app.isPackaged) return ACTIVITY
  return trim(process.env.LAUNCHER_ACTIVITY) ?? trim(process.env.LAUNCHER_PORTWATCH) ?? ACTIVITY
}

const EVERY_MS = 30 * 60 * 1000
const MIN_GAP_MS = 5 * 60 * 1000

export class PortwatchService {
  private pc: PcSpecs | null = null
  private loadedAt = 0
  private loading: Promise<void> | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly onData: (data: PortwatchData | null, pc: PcSpecs) => void,
    private readonly onActivity: (data: ActivityData) => void = () => undefined
  ) {}

  start(): void {
    void this.load(true)
    this.timer = setInterval(() => void this.load(true), EVERY_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  /** force = ignora o intervalo mínimo (abertura e relógio) */
  load(force = false): Promise<void> {
    if (this.loading) return this.loading
    if (!force && Date.now() - this.loadedAt < MIN_GAP_MS) return Promise.resolve()
    this.loading = (async () => {
      try {
        const pc = (this.pc ??= await detectPc())
        this.onData(null, pc)
        const portwatch = fetchPortwatch(base()).then((data) => this.onData(data, pc))
        const activity = fetchActivity(activityBase()).then((data) => this.onActivity(data))
        const [pw, act] = await Promise.allSettled([portwatch, activity])
        if (pw.status === 'rejected') console.warn('[portwatch]', (pw.reason as Error).message)
        if (act.status === 'rejected') console.warn('[activity]', (act.reason as Error).message)
        if (pw.status === 'fulfilled' || act.status === 'fulfilled') this.loadedAt = Date.now()
      } catch (err) {
        console.warn('[portwatch]', (err as Error).message)
      } finally {
        this.loading = null
      }
    })()
    return this.loading
  }
}
