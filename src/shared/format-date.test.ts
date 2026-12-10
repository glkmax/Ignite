import { describe, expect, it } from 'vitest'
import { formatAgo, formatDate } from './format'

describe('datas', () => {
  it('data curta em português', () => {
    expect(formatDate('2026-12-09T16:09:21')).toBe('9 dez 2026')
    expect(formatDate('')).toBe('')
    expect(formatDate('não é data')).toBe('')
  })
  it('há quanto tempo', () => {
    const now = new Date('2026-12-09T12:00:00').getTime()
    expect(formatAgo(now - 20_000, now)).toBe('agora')
    expect(formatAgo(now - 5 * 60_000, now)).toBe('há 5 min')
    expect(formatAgo(now - 3 * 3600_000, now)).toBe('há 3 h')
    expect(formatAgo(now - 26 * 3600_000, now)).toBe('ontem')
    expect(formatAgo(now - 4 * 86400_000, now)).toBe('há 4 dias')
    expect(formatAgo(now - 60 * 86400_000, now)).toBe('10 out 2026')
  })
})
