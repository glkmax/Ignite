import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isUnder, parsePlan, planTouchedPaths, resolveInGame } from './plan'
import { fileNameFromUrl } from './steps/download'

describe('planTouchedPaths', () => {
  it('junta o que os passos movem, apagam ou baixam por cima', () => {
    const game = resolve('/jogos/GTA')
    const plan = parsePlan(
      JSON.stringify({
        steps: [
          { id: 'm', type: 'magnet', magnet: 'magnet:?xt=urn:btih:abc' },
          { id: 'd', type: 'download', urls: ['https://cdn.x/a/patch.rar?ex=1'], to: '{game}/tmp' },
          { id: 'x', type: 'extract', archive: '{game}/tmp/patch.rar' },
          { id: 'mv', type: 'move', from: '{game}/tmp/game.exe', to: '{game}/game.exe' },
          { id: 'rm', type: 'delete', paths: ['{game}/tmp', '../fora'] }
        ]
      })
    )
    const touched = planTouchedPaths(plan.steps, game, fileNameFromUrl)
    expect(touched).toEqual([join(game, 'tmp', 'patch.rar'), join(game, 'tmp', 'game.exe'), join(game, 'game.exe'), join(game, 'tmp')])
    expect(isUnder(join(game, 'GAME.EXE'), touched)).toBe(true)
    expect(isUnder(join(game, 'tmp', 'sub', 'y.dat'), touched)).toBe(true)
    expect(isUnder(join(game, 'tmpx', 'y.dat'), touched)).toBe(false)
    expect(isUnder(join(game, 'data.rpf'), touched)).toBe(false)
  })
})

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
  it('rejeita tipo desconhecido, id repetido, magnet ruim ou secundário vazio', () => {
    expect(() => parsePlan('{"steps":[{"id":"a","type":"x"}]}')).toThrow(/desconhecido/)
    const s = { id: 'a', type: 'delete', path: 'p' }
    expect(() => parsePlan(JSON.stringify({ steps: [s, s] }))).toThrow(/repetido/)
    expect(() => parsePlan('{"steps":[{"id":"m","type":"magnet","magnet":"http://x"}]}')).toThrow(/magnet/)
    expect(() => parsePlan(JSON.stringify({ steps: [s, { id: 'm', type: 'magnet', magnet: '' }] }))).toThrow(/m/)
    expect(() => parsePlan('{')).toThrow(/inválido/)
  })
  it('aceita magnet secundário com destino', () => {
    const p = parsePlan(JSON.stringify({ steps: [
      { id: 'g', type: 'magnet', magnet: 'magnet:?xt=urn:btih:a' },
      { id: 'x', type: 'magnet', magnet: 'magnet:?xt=urn:btih:b', to: '{game}/tmp' }
    ] }))
    expect(p.magnet).toContain('btih:a')
    expect(p.steps).toEqual([expect.objectContaining({ id: 'x', type: 'magnet', to: '{game}/tmp' })])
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

describe('install.example.json (o modelo que vai no repositório)', () => {
  const plan = parsePlan(readFileSync(join(__dirname, '../../../resources/game/install.example.json'), 'utf8'))
  it('é um plano válido, sem magnet e só com links de exemplo', () => {
    expect(plan.magnet).toBe('')
    expect(plan.steps.map((s) => s.type)).toEqual(['download', 'extract', 'move', 'delete'])
    const step = plan.steps[0]
    expect(step.type === 'download' && step.urls.every((u) => u.startsWith('https://example.com/'))).toBe(true)
  })
  it('move o game_scarlett_master.exe para a raiz da pasta do jogo, sem sair dela', () => {
    const move = plan.steps.find((s) => s.type === 'move')!
    expect(move.type === 'move' && resolveInGame('D:\\Jogo', move.to)).toBe(resolve('D:\\Jogo\\game_scarlett_master.exe'))
    expect(move.type === 'move' && resolveInGame('D:\\Jogo', move.from).startsWith(resolve('D:\\Jogo'))).toBe(true)
  })
})
