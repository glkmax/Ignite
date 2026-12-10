import { useEffect, useRef } from 'react'

interface Props {
  /** 0..1 */
  fraction: number
  indeterminate?: boolean
  label: string
}

const TAU = 0.25

/**
 * A linha do tempo do filme = o progresso. Os ticks chegam a cada 1 s; entre eles
 * a barra desliza por rAF escrevendo só a variável --p (transform, sem layout).
 */
export function ProgressTimeline({ fraction, indeterminate = false, label }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const shown = useRef(fraction)
  const target = useRef(fraction)

  useEffect(() => {
    target.current = fraction
    const el = ref.current
    if (!el) return
    // voltar (cancelamento) é imediato
    if (fraction < shown.current) {
      shown.current = fraction
      el.style.setProperty('--p', String(fraction))
      return
    }
    let raf = 0
    let last = performance.now()
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      shown.current += (target.current - shown.current) * (1 - Math.exp(-dt / TAU))
      if (Math.abs(target.current - shown.current) < 0.0005) shown.current = target.current
      el.style.setProperty('--p', shown.current.toFixed(5))
      if (shown.current !== target.current) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [fraction])

  return (
    <div
      ref={ref}
      className="linha-tempo"
      data-indeterminado={indeterminate || undefined}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(fraction * 100)}
      style={{ '--p': String(shown.current) } as React.CSSProperties}
    >
      <div className="linha-tempo__trilho" />
      <div className="linha-tempo__preenchimento" />
      <div className="linha-tempo__cabeca-pista">
        <div className="linha-tempo__cabeca" />
      </div>
      {indeterminate && <div className="linha-tempo__varredura" />}
    </div>
  )
}
