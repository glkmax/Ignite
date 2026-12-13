import { describe, expect, it } from 'vitest'
import { byRanking, type Ranked } from './order'

const port = (id: string, o: { rank?: number; race?: number; pwRec?: boolean; actRec?: boolean } = {}): Ranked & { id: string } => ({
  id,
  portwatch: o.race !== undefined || o.pwRec ? { recommended: o.pwRec ?? false, race: o.race ?? null } : null,
  activity: o.rank !== undefined || o.actRec ? { recommended: o.actRec ?? false, rank: o.rank ?? null } : null
})
const ids = (l: { id: string }[]): string[] => l.map((p) => p.id)

describe('ordem da lista de ports', () => {
  it('recomendado primeiro, depois pela posição no actiVIty, depois pela corrida, depois a ordem do arquivo', () => {
    const list = [
      port('sem-nada-1'),
      port('larp', { rank: 7, race: 90 }),
      port('neo', { race: 40 }),
      port('clancy', { rank: 1, race: 30 }),
      port('sem-nada-2'),
      port('vodka', { rank: 3, race: 93, pwRec: true }),
      port('outro', { race: 70 }),
      port('minixs', { rank: 8 })
    ]
    expect(ids(byRanking(list))).toEqual(['vodka', 'clancy', 'larp', 'minixs', 'outro', 'neo', 'sem-nada-1', 'sem-nada-2'])
  })

  it('o recomendado pelo actiVIty também sobe; a lista original não muda', () => {
    const list = [port('a', { rank: 1 }), port('b', { rank: 5, actRec: true }), port('c')]
    expect(ids(byRanking(list))).toEqual(['b', 'a', 'c'])
    expect(ids(list)).toEqual(['a', 'b', 'c'])
  })

  it('sem dados de nenhum site: a ordem do providers.json', () => {
    expect(ids(byRanking([port('x'), port('y'), port('z')]))).toEqual(['x', 'y', 'z'])
  })
})
