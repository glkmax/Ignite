/**
 * Controla o vídeo de fundo em três modos:
 *  - loop:   repouso, toca em loop.
 *  - track:  o quadro acompanha o progresso do download (alvo = fração × duração),
 *            aproximado com suavização exponencial, como o "smooth" do motor scroll-video.
 *            Com o alvo parado (pausa), converge e fica congelado sem gastar CPU.
 *
 * Sem foco ou minimizada, a janela fica atrás do jogo ou de outra: o vídeo pausa e volta com o foco.
 *  - finish: terminou o download: corre até o fim (a câmera se afasta) e volta ao loop.
 * O vídeo é codificado com keyframe a cada 8 quadros, então cada busca custa poucos ms.
 */
import { hasWindowFocus } from './window-focus'

export type VideoMode = 'loop' | 'track' | 'finish'

const TAU = 0.35 // segundos para chegar a ~63% do caminho até o alvo
/**
 * O filme é ida e volta (aproxima e afasta), para o loop não ter emenda.
 * O download usa só a ida: 100% = câmera mais perto. Ao terminar, 'finish' toca a volta
 * (a câmera se afasta) e emenda no loop sem salto.
 */
const TRACK_SPAN = 0.5
const FRAME = 1 / 30

export class VideoSync {
  private mode: VideoMode = 'loop'
  private target = 0
  private smooth = 0
  private raf = 0
  private last = 0
  private hidden = !hasWindowFocus()

  constructor(private readonly video: HTMLVideoElement) {
    video.muted = true
    video.playsInline = true
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('focus', this.onVisibility)
    window.addEventListener('blur', this.onVisibility)
    video.addEventListener('ended', this.onEnded)
    video.addEventListener('loadedmetadata', this.onMeta)
    this.apply()
  }

  setMode(mode: VideoMode): void {
    if (mode === this.mode) return
    // 'finish' só faz sentido saindo do modo track
    if (mode === 'finish' && this.mode !== 'track') mode = 'loop'
    this.mode = mode
    if (mode === 'track') this.smooth = this.video.currentTime || 0
    this.apply()
  }

  setTarget(fraction: number): void {
    this.target = Math.min(1, Math.max(0, fraction))
    if (this.mode === 'track') this.kick()
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('focus', this.onVisibility)
    window.removeEventListener('blur', this.onVisibility)
    this.video.removeEventListener('ended', this.onEnded)
    this.video.removeEventListener('loadedmetadata', this.onMeta)
  }

  private apply(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    const v = this.video
    if (this.hidden) {
      v.pause()
      return
    }
    switch (this.mode) {
      case 'loop':
        v.loop = true
        v.playbackRate = 1
        void v.play().catch(() => undefined)
        break
      case 'finish':
        v.loop = false
        v.playbackRate = 1
        void v.play().catch(() => undefined)
        break
      case 'track':
        v.loop = false
        v.pause()
        this.kick()
        break
    }
  }

  private kick(): void {
    if (this.raf || this.hidden) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.step)
  }

  private step = (now: number): void => {
    this.raf = 0
    const v = this.video
    const dur = v.duration
    if (!Number.isFinite(dur) || dur <= 0) return // onMeta chama kick de novo
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    const goal = this.target * Math.max(0, dur * TRACK_SPAN - 0.05)
    this.smooth += (goal - this.smooth) * (1 - Math.exp(-dt / TAU))
    const settled = Math.abs(goal - this.smooth) < FRAME / 2
    if (settled) this.smooth = goal
    if (!v.seeking && Math.abs(v.currentTime - this.smooth) >= FRAME / 2) v.currentTime = this.smooth
    // parado no alvo: não agenda mais quadros (CPU zero até o próximo progresso)
    if (!settled || v.seeking) this.raf = requestAnimationFrame(this.step)
  }

  private onEnded = (): void => {
    if (this.mode === 'finish') {
      this.mode = 'loop'
      this.video.currentTime = 0
      this.apply()
    }
  }

  private onMeta = (): void => {
    if (this.mode === 'track') this.kick()
  }

  private onVisibility = (): void => {
    const hidden = !hasWindowFocus()
    if (hidden === this.hidden) return
    this.hidden = hidden
    this.apply()
  }
}
