import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parsePlan, resolveInGame } from './plan'
import { fileNameFromUrl } from './steps/download'

describe('parsePlan', () => {
  it('lê o magnet como 1º item e os demais passos', () => {
    const p = parsePlan(
      JSON.stringify({
        steps: [
          { id: 'm', type: 'magnet', magnet: 'magnet:?xt=urn:btih:abc' },
          { id: 'a', type: 'download', url: 'https://x/y.rar' },
          { id: 'b', type: 'extract', archive: '{game}/y.rar' },
          { id: 'c', type: 'delete', path: '{game}/tmp' }
        ]
      })
    )
    expect(p.magnet).toContain('magnet:?')
    expect(p.steps).toHaveLength(3)
    expect(p.steps[0]).toMatchObject({ type: 'download', urls: ['https://x/y.rar'], to: '{game}' })
    expect(p.steps[1]).toMatchObject({ flatten: true, to: '{game}' })
  })
  it('rejeita tipo desconhecido, id repetido, magnet ruim ou fora do 1º lugar', () => {
    expect(() => parsePlan('{"steps":[{"id":"a","type":"x"}]}')).toThrow(/desconhecido/)
    const s = { id: 'a', type: 'delete', path: 'p' }
    expect(() => parsePlan(JSON.stringify({ steps: [s, s] }))).toThrow(/repetido/)
    expect(() => parsePlan('{"steps":[{"id":"m","type":"magnet","magnet":"http://x"}]}')).toThrow(/magnet/)
    expect(() => parsePlan(JSON.stringify({ steps: [s, { id: 'm', type: 'magnet', magnet: '' }] }))).toThrow(/primeiro/)
    expect(() => parsePlan('{')).toThrow(/inválido/)
  })
  it('aceita magnet vazio e sem passos', () => {
    expect(parsePlan('{"steps":[{"id":"m","type":"magnet","magnet":""}]}')).toMatchObject({ magnet: '', steps: [] })
    expect(parsePlan('{"steps":[]}')).toMatchObject({ magnet: '', steps: [] })
  })
})
describe('resolveInGame', () => {
  it('expande {game} e bloqueia fuga da pasta', () => {
    const g = resolve('jogo-teste')
    expect(resolveInGame(g, '{game}/tmp')).toBe(resolve(g, 'tmp'))
    expect(() => resolveInGame(g, '{game}/../x')).toThrow(/fora/)
    expect(() => resolveInGame(g, resolve('outro-lugar'))).toThrow(/fora/)
  })
})

describe('fileNameFromUrl', () => {
  it('ignora a query do CDN', () => {
    expect(fileNameFromUrl('https://cdn.x/a/b/game.part1.rar?ex=1&hm=2')).toBe('game.part1.rar')
  })
})
