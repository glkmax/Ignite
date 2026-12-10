/**
 * Mantém os dados do PortWatch em dia: lê as peças do PC uma vez, baixa os dados ao abrir, a cada 30 min e
 * quando o jogador manda verificar (no máximo a cada 5 min). Sem rede, a tela só não mostra as estatísticas.
 */
import { app } from 'electron'
import { detectPc } from './pc'
import { fetchPortwatch, PORTWATCH, type PcSpecs, type PortwatchData } from './portwatch'

/** LAUNCHER_PORTWATCH: outro endereço (servidor falso dos testes E2E); só fora do pacote. */
function base(): string {
  const override = !app.isPackaged ? process.env.LAUNCHER_PORTWATCH : undefined
  return override?.replace(/\/+$/, '') || PORTWATCH
}

const EVERY_MS = 30 * 60 * 1000
const MIN_GAP_MS = 5 * 60 * 1000

export class PortwatchService {
  private pc: PcSpecs | null = null
  private loadedAt = 0
  private loading: Promise<void> | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly onData: (data: PortwatchData | null, pc: PcSpecs) => void) {}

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
        this.pc ??= await detectPc()
        this.onData(null, this.pc)
        const data = await fetchPortwatch(base())
        this.loadedAt = Date.now()
        this.onData(data, this.pc)
      } catch (err) {
        console.warn('[portwatch]', (err as Error).message)
      } finally {
        this.loading = null
      }
    })()
    return this.loading
  }
}
