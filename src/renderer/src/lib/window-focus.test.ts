import { describe, expect, it } from 'vitest'
import { hasWindowFocus, trackWindowFocus } from './window-focus'

/** Janela de mentira: o bastante para focus/blur/visibilitychange e o atributo no <html>. */
function fakeWindow(state: { hidden: boolean; focus: boolean }) {
  const handlers = new Map<string, Set<() => void>>()
  const on = (type: string, fn: () => void): void => {
    if (!handlers.has(type)) handlers.set(type, new Set())
    handlers.get(type)!.add(fn)
  }
  const off = (type: string, fn: () => void): void => void handlers.get(type)?.delete(fn)
  const attrs = new Set<string>()
  const doc = {
    get hidden() {
      return state.hidden
    },
    hasFocus: () => state.focus,
    addEventListener: on,
    removeEventListener: off,
    documentElement: { toggleAttribute: (name: string, force: boolean) => void (force ? attrs.add(name) : attrs.delete(name)) }
  }
  const win = { document: doc, addEventListener: on, removeEventListener: off }
  const fire = (type: string): void => handlers.get(type)?.forEach((fn) => fn())
  return { win: win as unknown as Window, doc: doc as unknown as Document, attrs, fire, count: () => [...handlers.values()].reduce((n, s) => n + s.size, 0) }
}

describe('window focus', () => {
  it('only counts as focused when visible and focused', () => {
    expect(hasWindowFocus(fakeWindow({ hidden: false, focus: true }).doc)).toBe(true)
    expect(hasWindowFocus(fakeWindow({ hidden: false, focus: false }).doc)).toBe(false)
    expect(hasWindowFocus(fakeWindow({ hidden: true, focus: true }).doc)).toBe(false)
  })

  it('marks <html> with data-foco and follows focus, blur and visibility', () => {
    const state = { hidden: false, focus: true }
    const w = fakeWindow(state)
    const stop = trackWindowFocus(w.win)
    expect(w.attrs.has('data-foco')).toBe(true)

    state.focus = false
    w.fire('blur')
    expect(w.attrs.has('data-foco')).toBe(false)

    state.focus = true
    w.fire('focus')
    expect(w.attrs.has('data-foco')).toBe(true)

    state.hidden = true
    w.fire('visibilitychange')
    expect(w.attrs.has('data-foco')).toBe(false)

    stop()
    expect(w.count()).toBe(0)
  })
})
