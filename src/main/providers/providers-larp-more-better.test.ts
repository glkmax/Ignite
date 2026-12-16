import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'

// the providers.json that ships with the launcher, not a sample
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const lmb = real.find((p) => p.id === 'larp-more-better')!
const ctx = { game: 'D:\\Games\\GTA VI', exe: 'D:\\Games\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\larp-more-better', ports: 'D:\\Ports', appdata: 'C:\\Users\\me\\AppData\\Roaming', localappdata: 'C:\\Users\\me\\AppData\\Local' }

describe('Larp More Better provider (real providers.json)', () => {
  it('runs on any card and downloads only the universal package, not the source zip', () => {
    expect(lmb.gpu).toBeNull()
    expect(lmb.sources.map((s) => s.key)).toEqual(['larp-more-better/larp-more-better'])
    expect(matchAsset(lmb.asset, 'larp-more-better-v0.6.0-universal.zip')).toBe(true)
    for (const other of ['larp-more-better-v0.6.0-source-58cf4da.zip', 'larp-more-better-v0.6.0-SHA256SUMS.txt']) {
      expect(matchAsset(lmb.asset, other)).toBe(false)
    }
    expect(lmb.updateAsset).toBeNull()
  })

  it('writes game-dir.txt through configure.ps1 without its interactive Streamline and NVIDIA prompts', () => {
    for (const step of [lmb.setup[0], lmb.beforePlay[0]]) {
      const e = expandAction(step, ctx)
      expect(e.run).toBe('D:\\Ports\\larp-more-better/bin/configure.ps1')
      expect(e.args).toEqual(['-GameDir', 'D:\\Games\\GTA VI', '-NoStreamline', '-NoNvidia'])
      expect(step.optional).toBe(false)
    }
    const nv = lmb.setup[1]
    expect(nv.args).toEqual(['nv-profile', '--mb', '2048'])
    expect(nv).toMatchObject({ gpu: 'nvidia', admin: true, optional: true, once: true })
  })

  it('keeps saves, settings, the shader cache and the chosen game folder across updates', () => {
    for (const kept of ['data', 'cache-v06', 'game-dir.txt', 'options.ini', 'bindings.ini', 'env.ini']) {
      expect(lmb.preserve).toContain(kept)
    }
    expect(lmb.saves).toBe('{port}/data/7952987A/saves')
    expect(lmb.graphics).toBe('{port}/data/7952987A/settings.ini')
  })

  it('plays from its own launcher or straight into a profile', () => {
    expect(lmb.play.map((a) => a.run)).toEqual(['{port}/larp-launcher.exe', '{port}/ps5-pro.cmd', '{port}/series-x.cmd', '{port}/series-s.cmd'])
    expect(lmb.play[0].console).toBe(false)
    expect(lmb.play.slice(1).every((a) => a.console)).toBe(true)
  })
})
