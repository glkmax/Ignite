import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'
import { setTextFile } from './ini'
import { pickAsset, type ReleaseInfo } from './releases'

// the providers.json that ships with the launcher, not a sample
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const lmb = real.find((p) => p.id === 'larp-more-better')!
const ctx = { game: 'D:\\Games\\GTA VI', exe: 'D:\\Games\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\larp-more-better', ports: 'D:\\Ports', appdata: 'C:\\Users\\me\\AppData\\Roaming', localappdata: 'C:\\Users\\me\\AppData\\Local' }

function release(tag: string, names: string[]): ReleaseInfo {
  return { tag, name: tag, publishedAt: '2026-12-21T00:00:00Z', prerelease: false, notes: '', url: null, assets: names.map((name) => ({ name, size: 1, url: `https://example.test/${name}` })) }
}

describe('Larp More Better provider (real providers.json)', () => {
  it('runs on any card and matches the LarpMoreBetter-<version>.zip packages of v0.7.0 and later', () => {
    expect(lmb.gpu).toBeNull()
    expect(lmb.sources.map((s) => s.key)).toEqual(['larp-more-better/larp-more-better'])
    for (const name of ['LarpMoreBetter-0.8.1.zip', 'LarpMoreBetter-0.7.0-hotfix2.zip', 'LarpMoreBetter-0.7.0-experimental.zip']) {
      expect(matchAsset(lmb.asset, name)).toBe(true)
    }
    for (const other of ['LarpMoreBetter-0.8.1.SHA256SUMS.txt', 'enable-large-pages.ps1', 'larp-more-better-v0.6.3-universal.zip']) {
      expect(matchAsset(lmb.asset, other)).toBe(false)
    }
    // a drop-in only patches one exact earlier version: never used as an update
    expect(lmb.updateAsset).toBeNull()
  })

  it('installs the full package even though the drop-in sorts first in the release', () => {
    const r = release('v0.8.1', ['LarpMoreBetter-0.8.1-dropin-from-0.8.0.zip', 'LarpMoreBetter-0.8.1.SHA256SUMS.txt', 'LarpMoreBetter-0.8.1.zip'])
    expect(pickAsset(r, lmb.asset)?.name).toBe('LarpMoreBetter-0.8.1.zip')
    const hotfix = release('v0.7.0-hotfix2', ['LarpMoreBetter-0.7.0-hotfix2-dropin.zip', 'LarpMoreBetter-0.7.0-hotfix2.zip'])
    expect(pickAsset(hotfix, lmb.asset)?.name).toBe('LarpMoreBetter-0.7.0-hotfix2.zip')
  })

  it('points its launcher at the game through game-dir.txt before every play', async () => {
    for (const step of [lmb.setup[0], lmb.beforePlay[0]]) {
      const e = expandAction(step, ctx)
      expect(e.run).toBe('')
      expect(e.ini).toEqual({ format: 'text', file: 'D:\\Ports\\larp-more-better/game-dir.txt', set: {}, content: 'D:\\Games\\GTA VI' })
      expect(step.optional).toBe(false)
    }
    const nv = lmb.setup[1]
    expect(nv.run).toBe('{port}/bin/larp.exe')
    expect(nv.args).toEqual(['nv-profile', '--mb', '2048'])
    expect(nv).toMatchObject({ gpu: 'nvidia', admin: true, optional: true, once: true })

    const dir = await mkdtemp(join(tmpdir(), 'lmb-'))
    try {
      const file = join(dir, 'game-dir.txt')
      await writeFile(file, '\uFEFFC:\\Old\\Folder\r\n', 'utf8')
      await setTextFile(file, ctx.game)
      expect(await readFile(file, 'utf8')).toBe('D:\\Games\\GTA VI')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('keeps saves, lmb.toml, the shader caches and the legacy files its launcher migrates', () => {
    for (const kept of ['data', 'lmb.toml', 'lmb.toml.bak', 'cache-v07', 'cache-v06', 'logs', 'game-dir.txt', 'options.ini', 'bindings.ini', 'env.ini']) {
      expect(lmb.preserve).toContain(kept)
    }
    expect(lmb.saves).toBe('{port}/data/7952987A/saves')
    expect(lmb.graphics).toBe('{port}/data/7952987A/settings.ini')
  })

  it('plays from its own launcher or straight into a profile with --play --profile', () => {
    expect(lmb.play.every((a) => a.run === '{port}/larp-launcher.exe' && !a.console)).toBe(true)
    expect(lmb.play.map((a) => a.args)).toEqual([[], ['--play', '--profile', 'ps5-pro'], ['--play', '--profile', 'series-x'], ['--play', '--profile', 'series-s']])
  })
})
