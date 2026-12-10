/**
 * Estimador de velocidade/ETA com média móvel exponencial.
 * A velocidade instantânea do BitTorrent oscila muito; a EMA deixa o ETA estável
 * sem ficar lento demais para reagir a mudanças reais.
 */
export class EtaEstimator {
  private ema: number | null = null
  private samples = 0

  constructor(
    private readonly alpha = 0.2,
    /** amostras antes de mostrar ETA (evita "3 dias" no primeiro segundo) */
    private readonly warmup = 3
  ) {}

  push(instantSpeed: number): number {
    const v = Math.max(0, instantSpeed)
    this.ema = this.ema === null ? v : this.alpha * v + (1 - this.alpha) * this.ema
    this.samples++
    return this.ema
  }

  get speed(): number {
    return this.ema ?? 0
  }

  eta(remainingBytes: number): number | null {
    if (remainingBytes <= 0) return 0
    if (this.samples < this.warmup || this.ema === null || this.ema < 1) return null
    return remainingBytes / this.ema
  }

  reset(): void {
    this.ema = null
    this.samples = 0
  }
}
