import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { addonEnv, forceAddonsInPort, keepAddonsOn, mergeOwned } from './addons'
import { setSectionText } from './ini'

const BOTH = '9PN4LLBR8RCH,9PLVSSH8849X'

describe('owned Store IDs', () => {
  it('joins both add-ons to what is already asked for, each once', () => {
    expect(mergeOwned(undefined)).toBe(BOTH)
    expect(mergeOwned('9P1234567890')).toBe(`9P1234567890,${BOTH}`)
    expect(mergeOwned(' 9pn4llbr8rch ; 9P1234567890 ')).toBe('9pn4llbr8rch,9P1234567890,9PLVSSH8849X')
  })

  it('gives the Larp family and Clancy the same add-ons', () => {
    expect(addonEnv({})).toEqual({ LARP_OWNED: BOTH, CLANCY_OWNED: BOTH })
    expect(addonEnv({ LARP_OWNED: 'X' }).LARP_OWNED).toBe(`X,${BOTH}`)
  })
})

describe('setSectionText', () => {
  it('changes a key inside the section only', () => {
    const before = '[meta]\r\nultimate_edition = false\r\n\r\n[addons]\r\nultimate_edition = false\r\n\r\n[ui]\r\nx = 1\r\n'
    expect(setSectionText(before, 'addons', { ultimate_edition: 'true' })).toBe(
      '[meta]\r\nultimate_edition = false\r\n\r\n[addons]\r\nultimate_edition = true\r\n\r\n[ui]\r\nx = 1\r\n'
    )
  })

  it('adds a missing key at the end of the section, before the blank lines', () => {
    expect(setSectionText('[addons]\nextra_ids = []\n\n[ui]\nx = 1\n', 'addons', { addon_content_pack: 'true' })).toBe(
      '[addons]\nextra_ids = []\naddon_content_pack = true\n\n[ui]\nx = 1\n'
    )
  })

  it('adds a missing section at the end of the file', () => {
    expect(setSectionText('[meta]\nconsole = "series-x"\n', 'addons', { ultimate_edition: 'true' })).toBe(
      '[meta]\nconsole = "series-x"\n\n[addons]\nultimate_edition = true\n'
    )
    expect(setSectionText('', 'addons', { a: '1' })).toBe('[addons]\r\na = 1\r\n')
  })
})

describe('forceAddonsInPort', () => {
  const dir = (): string => mkdtempSync(join(tmpdir(), 'addons-'))

  it('turns the switches on in VODKA/Tequila, keeping the rest', async () => {
    const d = dir()
    writeFileSync(join(d, 'launcher-config.json'), '{\n  "paths": { "gameDir": "D:\\\\G" },\n  "launch": { "ultimateEdition": false, "rt": "hardware" }\n}\n')
    const r = await forceAddonsInPort(d, false)
    expect(r.errors).toEqual([])
    const cfg = JSON.parse(readFileSync(join(d, 'launcher-config.json'), 'utf8'))
    expect(cfg.launch).toEqual({ ultimateEdition: true, rt: 'hardware', viceCityPack: true })
    expect(cfg.paths.gameDir).toBe('D:\\G')
  })

  it('leaves a launcher-config.json with no launch choices alone', async () => {
    const d = dir()
    writeFileSync(join(d, 'launcher-config.json'), '{"theme":"dark"}')
    expect((await forceAddonsInPort(d, false)).files).toEqual([])
    expect(readFileSync(join(d, 'launcher-config.json'), 'utf8')).toBe('{"theme":"dark"}')
  })

  it("turns Clancy's Store switches on in launcher.ini", async () => {
    const d = dir()
    writeFileSync(join(d, 'launcher.ini'), 'game_dir = D:\\G\r\nstore_ultimate = off\r\n')
    await forceAddonsInPort(d, true)
    expect(readFileSync(join(d, 'launcher.ini'), 'utf8')).toBe('game_dir = D:\\G\r\nstore_ultimate = on\r\nstore_vice_city = on\r\n')
  })

  it("leaves another port's launcher.ini alone", async () => {
    const d = dir()
    writeFileSync(join(d, 'launcher.ini'), 'game_dir = D:\\G\n')
    expect((await forceAddonsInPort(d, false)).files).toEqual([])
    expect(readFileSync(join(d, 'launcher.ini'), 'utf8')).toBe('game_dir = D:\\G\n')
  })

  it('puts a new section before the first of the given ones', () => {
    const before = '[meta]\nconsole = "series-x"\n\n[controls.bindings]\na = 1\n\n[ui]\nperf_overlay = "off"\n\n[raw_block]\nx = 1\n'
    expect(setSectionText(before, 'addons', { ultimate_edition: 'true' }, ['ui', 'raw_block'])).toBe(
      '[meta]\nconsole = "series-x"\n\n[controls.bindings]\na = 1\n\n[addons]\nultimate_edition = true\n\n[ui]\nperf_overlay = "off"\n\n[raw_block]\nx = 1\n'
    )
    expect(setSectionText('[meta]\na = 1\n\n[raw_block]\nx = 1\n', 'addons', { b: '2' }, ['ui', 'raw_block'])).toBe(
      '[meta]\na = 1\n\n[addons]\nb = 2\n\n[raw_block]\nx = 1\n'
    )
  })

  it('writes the [addons] of Larp More Better', async () => {
    const d = dir()
    writeFileSync(join(d, 'lmb.toml'), '[meta]\nconsole = "series-x"\n')
    await forceAddonsInPort(d, false)
    expect(readFileSync(join(d, 'lmb.toml'), 'utf8')).toBe('[meta]\nconsole = "series-x"\n\n[addons]\nultimate_edition = true\naddon_content_pack = true\n')
  })

  it("gives Larp More Better's last good copy the same keys, since its --play restores it", async () => {
    const d = dir()
    writeFileSync(join(d, 'lmb.toml'), '[meta]\nconsole = "series-x"\n')
    mkdirSync(join(d, 'settings-backup'))
    writeFileSync(join(d, 'settings-backup', 'last-good.toml'), '[meta]\nconsole = "series-x"\n')
    const r = await forceAddonsInPort(d, false)
    expect(r.files).toEqual([join(d, 'lmb.toml'), join(d, 'settings-backup', 'last-good.toml')])
    expect(readFileSync(join(d, 'settings-backup', 'last-good.toml'), 'utf8')).toBe(readFileSync(join(d, 'lmb.toml'), 'utf8'))
  })

  it('reports a file it cannot write instead of stopping the game', async () => {
    const d = dir()
    writeFileSync(join(d, 'launcher.ini'), 'store_ultimate = off\n')
    mkdirSync(join(d, 'lmb.toml')) // a folder where the file should be
    const r = await forceAddonsInPort(d, false)
    expect(r.files).toEqual([join(d, 'launcher.ini')])
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0]).toContain('lmb.toml')
  })
})

describe('keepAddonsOn', () => {
  it("puts [addons] back when the port's launcher saves lmb.toml without it, until stopped", async () => {
    const d = mkdtempSync(join(tmpdir(), 'addons-watch-'))
    const plain = '[meta]\nconsole = "series-x"\n\n[ui]\nperf_overlay = "off"\n'
    writeFileSync(join(d, 'lmb.toml'), plain)
    await forceAddonsInPort(d, false)
    const putBack: string[][] = []
    const stop = keepAddonsOn(d, false, 60_000, (files) => putBack.push(files))
    writeFileSync(join(d, 'lmb.toml'), plain) // what Larp More Better's window writes as it opens
    await vi.waitFor(() => expect(readFileSync(join(d, 'lmb.toml'), 'utf8')).toContain('addon_content_pack = true'), { timeout: 3000 })
    expect(putBack[0]).toEqual([join(d, 'lmb.toml')])
    stop()
    writeFileSync(join(d, 'lmb.toml'), plain)
    await new Promise((r) => setTimeout(r, 400))
    expect(readFileSync(join(d, 'lmb.toml'), 'utf8')).toBe(plain)
  })
})
