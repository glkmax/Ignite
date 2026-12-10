import { describe, expect, it } from 'vitest'
import { cacheIsFresh, CACHE_MAX_AGE_MS, MAX_TRACKERS, parseTrackers } from './tracker-list'

describe('parseTrackers', () => {
  it('mantém só udp/http/https válidos, sem repetidos', () => {
    const text = ['udp://a.org:1337/announce', '', 'UDP://A.org:1337/announce', 'http://b.org/announce', 'ws://c.org', 'lixo', 'udp://'].join('\r\n')
    expect(parseTrackers(text)).toEqual(['udp://a.org:1337/announce', 'http://b.org/announce'])
  })
  it('limita a quantidade', () => {
    const text = Array.from({ length: 100 }, (_, i) => `udp://t${i}.org:80/announce`).join('\n')
    expect(parseTrackers(text)).toHaveLength(MAX_TRACKERS)
  })
})

describe('cacheIsFresh', () => {
  const c = { fetchedAt: 1000, trackers: ['udp://a.org:1/announce'] }
  it('vale dentro do prazo e não vale depois, vazio ou ausente', () => {
    expect(cacheIsFresh(c, 1000 + CACHE_MAX_AGE_MS - 1)).toBe(true)
    expect(cacheIsFresh(c, 1000 + CACHE_MAX_AGE_MS)).toBe(false)
    expect(cacheIsFresh({ ...c, trackers: [] }, 1001)).toBe(false)
    expect(cacheIsFresh(null, 1)).toBe(false)
  })
})
