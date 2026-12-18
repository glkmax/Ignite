import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ screen: {} }))

import { hidesOnPlay } from './runner'

describe('hidesOnPlay', () => {
  it('never hides a port .exe, so its own launcher window shows', () => {
    expect(hidesOnPlay({ run: 'C:\\ports\\larp-more-better\\larp-launcher.exe', console: false, admin: false })).toBe(false)
    expect(hidesOnPlay({ run: 'C:\\ports\\vodka\\vodka-launcher.exe', console: false, admin: false })).toBe(false)
  })

  it('hides the console of a script host unless the port asks for it', () => {
    expect(hidesOnPlay({ run: 'C:\\ports\\p\\play.cmd', console: false, admin: false })).toBe(true)
    expect(hidesOnPlay({ run: 'C:\\ports\\p\\play.BAT', console: false, admin: false })).toBe(true)
    expect(hidesOnPlay({ run: 'C:\\ports\\p\\bin\\play.ps1', console: false, admin: false })).toBe(true)
    expect(hidesOnPlay({ run: 'C:\\ports\\p\\series-x.cmd', console: true, admin: false })).toBe(false)
  })

  it('hides the PowerShell that asks for elevation', () => {
    expect(hidesOnPlay({ run: 'C:\\ports\\p\\game.exe', console: false, admin: true })).toBe(true)
  })
})
