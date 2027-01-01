import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, expandTokens, matchAsset, parseProvidersConfig } from './config'

// the providers.json shipped with the launcher, not a sample
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const suspect = real.find((p) => p.id === 'suspect')!
const ctx = { game: 'D:\\Games\\GTA VI', exe: 'D:\\Games\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\suspect', ports: 'D:\\Ports', appdata: 'C:\\Users\\me\\AppData\\Roaming', localappdata: 'C:\\Users\\me\\AppData\\Local' }

describe('Suspect provider (real providers.json)', () => {
  it('downloads its launcher, not the engines nor the file for old installs', () => {
    expect(suspect.gpu).toBeNull()
    expect(matchAsset(suspect.asset, 'Suspect-Launcher.exe')).toBe(true)
    for (const other of ['VIctory-Suspect-Launcher.exe', 'Suspect-Native-3.3.1.exe', 'Suspect-Classic-3.2.1.zip', 'Suspect-v3.3.1-source.zip']) expect(matchAsset(suspect.asset, other)).toBe(false)
  })

  it('opens its launcher, or the game with the engine last used', () => {
    expect(suspect.play.map((a) => expandAction(a, ctx)).map((a) => [a.run, a.args])).toEqual([
      ['D:\\Ports\\suspect/Suspect-Launcher.exe', []],
      ['D:\\Ports\\suspect/Suspect-Launcher.exe', ['--play']]
    ])
  })

  it('sets the game folder, but never makes the data folder while the one of 2.x waits to be renamed', () => {
    expect(suspect.beforePlay.map((a) => expandAction(a, ctx).ini)).toEqual([
      { format: 'json', file: 'C:\\Users\\me\\AppData\\Local\\Suspect\\launcher\\config.json', set: { game_dir: ctx.game }, unless: 'C:\\Users\\me\\AppData\\Local\\VIctorySuspect' }
    ])
  })

  it("finds Suspect Native's saves (with storage) and settings", () => {
    expect(expandTokens(suspect.saves!, ctx)).toBe('C:\\Users\\me\\AppData\\Local/Suspect/native/home/data/7952987A/saves')
    expect(suspect.savesWith).toEqual(['storage'])
    expect(expandTokens(suspect.graphics!, ctx)).toBe('C:\\Users\\me\\AppData\\Local/Suspect/native/home/data/7952987A/settings.ini')
  })

  it('unless: only with a file to write', () => {
    const parse = (step: object): unknown => parseProvidersConfig(JSON.stringify([{ id: 'x', name: 'X', repo: 'a/b', play: 'y.exe', setup: step }]))
    expect(() => parse({ run: 'z.exe', unless: 'f' })).toThrow(/unless/)
    expect(() => parse({ text: 'a.txt', content: '', unless: 'f' })).not.toThrow()
  })
})
