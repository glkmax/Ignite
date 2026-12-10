import { afterEach, describe, expect, it } from 'vitest'
import { formatAgo, formatBytes, formatDate, formatPercent } from '../format'
import { messages, resolveLocale, setLocale, t } from '.'

afterEach(() => setLocale('pt-BR')) // o setup dos testes usa pt-BR

describe('idioma pelo sistema', () => {
  it('inglês por padrão; pt-BR quando o Windows é do Brasil ou em português', () => {
    expect(resolveLocale('auto', ['en-US'], 'US')).toBe('en')
    expect(resolveLocale('auto', ['es-ES', 'en-US'], 'ES')).toBe('en')
    expect(resolveLocale('auto', [], '')).toBe('en')
    expect(resolveLocale('auto', ['pt-BR'], 'BR')).toBe('pt-BR')
    expect(resolveLocale('auto', ['en-US'], 'BR')).toBe('pt-BR') // Windows em inglês, região Brasil
    expect(resolveLocale('auto', ['pt-PT'], 'PT')).toBe('pt-BR')
  })
  it('escolha nos Ajustes vale mais que o sistema', () => {
    expect(resolveLocale('en', ['pt-BR'], 'BR')).toBe('en')
    expect(resolveLocale('pt-BR', ['en-US'], 'US')).toBe('pt-BR')
  })
})

describe('dicionários', () => {
  it('pt-BR tem as mesmas chaves que o inglês, sem texto vazio', () => {
    const walk = (a: unknown, b: unknown, path: string): void => {
      if (typeof a === 'object' && a !== null && !Array.isArray(a)) {
        expect(Object.keys(b as object).sort(), path).toEqual(Object.keys(a).sort())
        for (const k of Object.keys(a)) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)
      } else {
        expect(typeof b, path).toBe(typeof a)
        if (typeof a === 'string') expect((b as string).trim(), path).not.toBe('')
      }
    }
    walk(messages.en, messages['pt-BR'], 'messages')
  })
  it('t() segue o idioma atual', () => {
    setLocale('en')
    expect(t().common.calculating).toBe('calculating')
    setLocale('pt-BR')
    expect(t().common.calculating).toBe('calculando')
  })
})

describe('formatos por idioma', () => {
  const now = new Date('2026-12-09T12:00:00').getTime()
  it('inglês', () => {
    setLocale('en')
    expect(formatDate('2026-12-09T16:09:21')).toBe('Dec 9, 2026')
    expect(formatAgo(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(formatAgo(now - 26 * 3600_000, now)).toBe('yesterday')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatPercent(0.4567)).toBe('45.7')
  })
  it('português', () => {
    expect(formatDate('2026-12-09T16:09:21')).toBe('9 dez 2026')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatPercent(0.4567)).toBe('45,7')
    expect(formatPercent(0.9999)).toBe('99,9')
  })
})
