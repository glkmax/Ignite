import { describe, expect, it } from 'vitest'
import { EtaEstimator } from './eta'

describe('EtaEstimator', () => {
  it('não mostra ETA antes do aquecimento', () => {
    const e = new EtaEstimator(0.2, 3)
    e.push(1000)
    e.push(1000)
    expect(e.eta(10_000)).toBeNull()
    e.push(1000)
    expect(e.eta(10_000)).toBeCloseTo(10)
  })

  it('suaviza picos de velocidade', () => {
    const e = new EtaEstimator(0.2, 1)
    for (let i = 0; i < 20; i++) e.push(1000)
    e.push(100_000)
    expect(e.speed).toBeLessThan(25_000)
    expect(e.speed).toBeGreaterThan(1000)
  })

  it('ETA zero quando não falta nada e null sem velocidade', () => {
    const e = new EtaEstimator(0.2, 1)
    expect(e.eta(0)).toBe(0)
    e.push(0)
    expect(e.eta(500)).toBeNull()
  })

  it('reset volta ao estado inicial', () => {
    const e = new EtaEstimator(0.2, 1)
    e.push(5000)
    e.reset()
    expect(e.speed).toBe(0)
    expect(e.eta(100)).toBeNull()
  })
})
