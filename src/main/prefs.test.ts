import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

const { DEFAULT_PREFS, parsePrefs } = await import('./prefs')

describe('prefs', () => {
  it('closes nothing on play by default', () => {
    expect(DEFAULT_PREFS.closeOnPlay).toBe(false)
    expect(parsePrefs('{}').closeOnPlay).toBe(false)
  })

  it('reads closeOnPlay only when it is exactly true', () => {
    expect(parsePrefs('{"closeOnPlay":true}').closeOnPlay).toBe(true)
    expect(parsePrefs('{"closeOnPlay":false}').closeOnPlay).toBe(false)
    expect(parsePrefs('{"closeOnPlay":"true"}').closeOnPlay).toBe(false)
    expect(parsePrefs('{"closeOnPlay":1}').closeOnPlay).toBe(false)
  })

  it('falls back to the defaults on a broken or empty file', () => {
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS)
  })
})
