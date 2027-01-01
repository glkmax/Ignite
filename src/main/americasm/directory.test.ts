import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanText, fetchDirectory, joinLink, parseDirectory } from './directory'

const ID = (c: string): string => `cta:${c.repeat(32)}`

describe('joinLink', () => {
  it('only makes links to server ids', () => {
    expect(joinLink(ID('a'))).toBe(`americasm://connect/${ID('a')}`)
    for (const bad of [undefined, null, 7, '', 'a'.repeat(32), ID('A'), ID('g'), `${ID('a')}0`, `${ID('a')}\n`, `${ID('a')}/x`, `${ID('a')}?x=1`, ` ${ID('a')}`]) expect(joinLink(bad)).toBeNull()
  })
})

describe('cleanText', () => {
  it('leaves one line without invisible or direction characters', () => {
    expect(cleanText('  Vice\r\n\tCity\u0000  RP ', 50)).toBe('Vice City RP')
    expect(cleanText('ab\u202Ecd\u200B\u2066e', 50)).toBe('abcde')
    expect(cleanText('Cidade São João 🌴', 50)).toBe('Cidade São João 🌴')
    expect(cleanText(12, 50)).toBe('')
  })
  it('cuts long text without breaking an emoji in half', () => {
    expect(cleanText('abcdefgh', 5)).toBe('abcd…')
    expect(cleanText('abc🌴🌴🌴', 5)).toBe('abc🌴…')
  })
})

describe('parseDirectory', () => {
  it('puts servers with players first and skips what it cannot use', () => {
    const list = parseDirectory([
      { server_id: ID('a'), name: 'Beta', players: 0, max_players: 64, tags: ['rp', 3, ' ', 'eu'] },
      { server_id: ID('b'), name: 'Alfa', players: 0, max_players: 32, whitelisted: true },
      { server_id: ID('c'), name: 'Zeta', description: 'Races', players: 12, max_players: 12 },
      { server_id: ID('c'), name: 'Again', players: 99 },
      { server_id: 'cta:x', name: 'Bad id', players: 99 },
      { server_id: ID('d'), players: '5', max_players: -1 },
      null,
      'x'
    ])
    expect(list.map((s) => s.name)).toEqual(['Zeta', 'Alfa', 'Beta', 'dddddddd'])
    expect(list[0]).toEqual({ id: ID('c'), name: 'Zeta', description: 'Races', players: 12, maxPlayers: 12, tags: [], whitelisted: false })
    expect(list[1].whitelisted).toBe(true)
    expect(list[2].tags).toEqual(['rp', 'eu'])
    expect(list[3]).toMatchObject({ players: 0, maxPlayers: 0 })
  })
  it('refuses anything that is not a list', () => {
    for (const bad of [null, {}, 'x', { servers: [] }]) expect(() => parseDirectory(bad)).toThrow('unexpected data')
    expect(parseDirectory([])).toEqual([])
  })
})

describe('fetchDirectory', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: string, status = 200): void => void vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))
  it('reads the list', async () => {
    answer(JSON.stringify([{ server_id: ID('a'), name: 'One' }]))
    expect(await fetchDirectory('https://x.test')).toHaveLength(1)
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://x.test/v1/directory')
  })
  it('fails on an HTTP error, a page that is not JSON or something too big', async () => {
    answer('[]', 503)
    await expect(fetchDirectory()).rejects.toThrow('HTTP 503')
    answer('<html>')
    await expect(fetchDirectory()).rejects.toThrow()
    answer(`[${' '.repeat(2_000_001)}]`)
    await expect(fetchDirectory()).rejects.toThrow('unexpected data')
  })
})
