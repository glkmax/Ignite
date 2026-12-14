import { describe, expect, it } from 'vitest'
import { initialWindowSize } from './window-size'

describe('tamanho da janela ao abrir', () => {
  it('Full HD a 100%: abre maior que o 1280x720 de antes', () => {
    expect(initialWindowSize({ width: 1920, height: 1032 })).toEqual({ width: 1480, height: 860 })
  })
  it('Full HD a 125% (1536x824 livres): cresce o que cabe, na mesma proporção', () => {
    const s = initialWindowSize({ width: 1536, height: 824 })
    expect(s.height).toBe(758)
    expect(s.width).toBe(1305)
    expect(s.width).toBeGreaterThan(1280)
  })
  it('tela grande não passa do tamanho desejado', () => {
    expect(initialWindowSize({ width: 2560, height: 1400 })).toEqual({ width: 1480, height: 860 })
  })
  it('tela pequena: nunca menor que 1280x720, salvo se nem isso couber', () => {
    expect(initialWindowSize({ width: 1366, height: 728 })).toEqual({ width: 1280, height: 720 })
    expect(initialWindowSize({ width: 1200, height: 650 })).toEqual({ width: 1200, height: 650 })
  })
})
