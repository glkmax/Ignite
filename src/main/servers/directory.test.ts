import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MultiplayerId } from '../../shared/ipc'
import { byPlayers, cleanAddress, cleanText, fetchDirectory, MULTIPLAYERS } from './directory'

const ID = (c: string): string => `cta:${c.repeat(32)}`
const H = (c: string): string => c.repeat(64)
const mod = (id: MultiplayerId) => MULTIPLAYERS.find((m) => m.id === id)!
const parse = (id: MultiplayerId, raw: unknown) => mod(id).parse(raw)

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

describe('cleanAddress', () => {
  it('takes only a plain host:port', () => {
    for (const ok of ['1.2.3.4:7788', 'cried-bobby.tun.ply.gg:14684', '[2409:8a3c::77bc]:30121']) expect(cleanAddress(ok)).toBe(ok)
    for (const bad of [undefined, 7, '', '1.2.3.4', '1.2.3.4:0', '1.2.3.4:70000', 'a b:1', 'x/../y:1', 'a?b=1:2', '-x:1', '1.2.3.4:77\n', 'user@host:1']) expect(cleanAddress(bad)).toBeNull()
  })
})

describe('AmericasM', () => {
  it('reads the list and skips what it cannot use', () => {
    const list = parse('americasm', [
      { server_id: ID('a'), name: 'Beta', players: 0, max_players: 64, tags: ['rp', 3, ' ', 'eu'], server_version: '6.4.2' },
      { server_id: ID('b'), name: 'Alfa', max_players: 32, whitelisted: true },
      { server_id: ID('a'), name: 'Again', players: 99 },
      { server_id: 'cta:x', name: 'Bad id', players: 99 },
      { server_id: `${ID('c')}/x`, name: 'Bad id', players: 99 },
      { server_id: ID('d'), players: '5', max_players: -1 },
      null,
      'x'
    ])
    expect(list.map((s) => s.server.name)).toEqual(['Beta', 'Alfa', 'dddddddd'])
    expect(list[0]).toEqual({
      link: `americasm://connect/${ID('a')}`,
      server: {
        id: `americasm:${ID('a')}`,
        mod: 'americasm',
        name: 'Beta',
        description: '',
        players: 0,
        maxPlayers: 64,
        playersInReview: false,
        tags: ['rp', 'eu'],
        access: 'open',
        version: '6.4.2',
        official: false
      }
    })
    expect(list[1].server.access).toBe('whitelist')
    expect(list[2].server).toMatchObject({ players: 0, maxPlayers: 0, version: null })
  })
})

describe('FasterMP', () => {
  const server = { name: 'RP', join: '1.2.3.4:30120', key: H('a'), fingerprint: H('b'), players: ['x', 'y'], max_players: 100, tags: ['build-219', 'first-join-v1', 'roleplay'] }
  it('makes the link of its website, with the address and the certificate', () => {
    const [s] = parse('fastermp', { servers: [server] })
    expect(s.link).toBe(`sixm://join/1.2.3.4%3A30120?fp=${H('b')}`)
    expect(s.server).toMatchObject({ id: `fastermp:${H('a')}`, players: 2, maxPlayers: 100, version: '219', tags: ['roleplay'], access: 'open' })
  })
  it('counts hidden players, sees the whitelist and marks numbers under review', () => {
    const list = parse('fastermp', {
      servers: [
        { ...server, key: H('1'), players: [], player_count: 4, tags: ['Whitelist', 'build-any'] },
        { ...server, key: H('2'), player_count: 999, population_review: true }
      ]
    }).map((s) => s.server)
    expect(list[0]).toMatchObject({ players: 4, access: 'whitelist', version: null })
    expect(list[1]).toMatchObject({ players: 100, playersInReview: true })
  })
  it('leaves out a server without a valid address, key or certificate', () => {
    expect(parse('fastermp', { servers: [{ ...server, join: '1.2.3.4:1&x' }, { ...server, key: 'x' }, { ...server, fingerprint: `${H('b')}&a=1` }] })).toEqual([])
  })
})

describe('VI:MP', () => {
  it('links by address; locked servers ask for a password', () => {
    const list = parse('vimp', {
      servers: [
        { name: 'One', ip: '1.2.3.4', port: 7788, players: 3, max_players: 32, version: '0.4.0', locked: true, official: true },
        { name: 'No address', port: 7788 },
        { name: 'Bad', ip: 'a/b', port: 7788 }
      ]
    })
    expect(list).toHaveLength(1)
    expect(list[0].link).toBe('vimp://connect/1.2.3.4:7788')
    expect(list[0].server).toMatchObject({ id: 'vimp:1.2.3.4:7788', access: 'password', official: true, version: '0.4.0' })
  })
})

describe('LeonidaMP', () => {
  it('has no link, and leaves out servers that are off or silent', () => {
    const on = { name: 'Official', address: '1.2.3.4:49251', online: true, ageSeconds: 20, players: 0, maxPlayers: 60000, signIn: 'required', official: true, version: '0.16.2' }
    const list = parse('leonidamp', { servers: [on, { ...on, address: '1.2.3.5:1', online: false }, { ...on, address: '1.2.3.6:1', ageSeconds: 500 }] })
    expect(list).toHaveLength(1)
    expect(list[0].link).toBeNull()
    expect(list[0].server).toMatchObject({ access: 'account', official: true, maxPlayers: 60000 })
  })
})

describe('every list', () => {
  it('refuses anything that is not a list of servers', () => {
    for (const m of MULTIPLAYERS) for (const bad of [null, {}, 'x', { servers: 'x' }]) expect(() => m.parse(bad), m.id).toThrow('unexpected data')
  })
  it('sorts by players, without the numbers under review', () => {
    const [a, b, c] = parse('vimp', { servers: [1, 2, 3].map((n) => ({ name: `S${n}`, ip: '1.1.1.1', port: n, players: n * 10 })) }).map((s) => s.server)
    expect([a, b, { ...c, playersInReview: true }].sort(byPlayers).map((s) => s.name)).toEqual(['S2', 'S1', 'S3'])
  })
})

describe('fetchDirectory', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body: string, status = 200): void => void vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))
  it('reads the list of the mod', async () => {
    answer(JSON.stringify([{ server_id: ID('a'), name: 'One' }]))
    expect(await fetchDirectory(mod('americasm'))).toHaveLength(1)
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://americasm.tech/v1/directory')
  })
  it('fails on an HTTP error, a page that is not JSON or something too big', async () => {
    answer('[]', 503)
    await expect(fetchDirectory(mod('americasm'))).rejects.toThrow('HTTP 503')
    answer('<html>')
    await expect(fetchDirectory(mod('americasm'))).rejects.toThrow()
    answer(`[${' '.repeat(4_000_001)}]`)
    await expect(fetchDirectory(mod('americasm'))).rejects.toThrow('unexpected data')
  })
})
