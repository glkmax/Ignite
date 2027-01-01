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

  it('forces no add-ons unless forceAddons is exactly true', () => {
    expect(DEFAULT_PREFS.forceAddons).toBe(false)
    expect(parsePrefs('{"forceAddons":true}').forceAddons).toBe(true)
    expect(parsePrefs('{"forceAddons":"true"}').forceAddons).toBe(false)
  })

  it('keeps the version in which the support popup was hidden', () => {
    expect(parsePrefs('{"supportHiddenIn":"1.0.21"}')).toEqual({ closeOnPlay: false, forceAddons: false, supportHiddenIn: '1.0.21' })
    for (const bad of ['true', '""', '7', 'null']) expect(parsePrefs(`{"supportHiddenIn":${bad}}`)).toEqual(DEFAULT_PREFS)
  })

  it('falls back to the defaults on a broken or empty file', () => {
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('null')).toEqual(DEFAULT_PREFS)
  })
})
