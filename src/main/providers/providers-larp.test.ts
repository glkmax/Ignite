import { cp } from 'node:fs/promises'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { matchAsset, parseProvidersConfig } from './config'
import { makePreserveFilter } from './extract'

const ok = (extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ providers: [{ id: 'p-1', name: 'P1', repo: 'dono/repo', play: 'a.cmd', ...extra }] })

describe('setup em lista, várias formas de jogar, preserve', () => {
  it('lê setup como lista com admin/optional/once', () => {
    const [p] = parseProvidersConfig(
      ok({
        updateAsset: '*-UPDATE.zip',
        preserve: ['data', './options.ini', 'cache/x/'],
        setup: [{ run: 'a.ps1' }, { run: 'b.bat', admin: true, optional: true, once: true, console: true }]
      })
    )
    expect(p.updateAsset).toBe('*-UPDATE.zip')
    expect(p.preserve).toEqual(['data', 'options.ini', 'cache/x'])
    expect(p.setup).toHaveLength(2)
    expect(p.setup[1]).toMatchObject({ admin: true, optional: true, once: true })
  })
  it('várias formas de jogar exigem label', () => {
    expect(() => parseProvidersConfig(ok({ play: [{ run: 'a.cmd' }, { run: 'b.cmd' }] }))).toThrow(/label/)
    const [p] = parseProvidersConfig(ok({ play: [{ run: 'a.cmd', label: 'A' }, { run: 'b.cmd', label: 'B' }] }))
    expect(p.play.map((a) => a.label)).toEqual(['A', 'B'])
  })
  it('lê beforePlay como ação ou lista; vazio por padrão', () => {
    expect(parseProvidersConfig(ok())[0].beforePlay).toEqual([])
    const [p] = parseProvidersConfig(ok({ beforePlay: { run: 'x.ps1', args: ['-GameDir', '{game}'] } }))
    expect(p.beforePlay).toHaveLength(1)
    expect(p.beforePlay[0].args).toEqual(['-GameDir', '{game}'])
  })
  it('flags precisam ser booleanas', () => {
    expect(() => parseProvidersConfig(ok({ setup: { run: 'a.bat', admin: 'sim' } }))).toThrow(/admin/)
  })
})

describe('padrões de arquivo do Larp', () => {
  const nvidia = ['larp-v1.3.0-windows-FULL.zip', 'larp-v1.3.1-rc.3-windows-FULL.zip']
  const amd = ['larp-v1.3.0-amd-windows-amd-FULL.zip', 'larp-v1.3.1-amd-rc.3-windows-amd-FULL.zip']
  const other = ['larp-v1.3.0-linux-linux-FULL.zip', 'larp-v1.3.1-arc-rc.3-windows-arc-FULL.zip']
  it('NVIDIA e AMD não se confundem, e Linux/Arc ficam de fora', () => {
    for (const n of nvidia) expect(matchAsset('larp-*-windows-FULL.zip', n)).toBe(true)
    for (const n of [...amd, ...other]) expect(matchAsset('larp-*-windows-FULL.zip', n)).toBe(false)
    for (const n of amd) expect(matchAsset('larp-*-windows-amd-FULL.zip', n)).toBe(true)
    for (const n of [...nvidia, ...other]) expect(matchAsset('larp-*-windows-amd-FULL.zip', n)).toBe(false)
  })
})

describe('preserve na extração', () => {
  it('não sobrescreve data/ e options.ini existentes, mas instala o resto', async () => {
    const root = mkdtempSync(join(tmpdir(), 'preserve-'))
    const src = join(root, 'src')
    const dst = join(root, 'dst')
    for (const d of [join(src, 'data'), join(dst, 'data')]) mkdirSync(d, { recursive: true })
    writeFileSync(join(src, 'data', 'save.bin'), 'novo')
    writeFileSync(join(src, 'data', 'extra.bin'), 'extra')
    writeFileSync(join(dst, 'data', 'save.bin'), 'MEU SAVE')
    writeFileSync(join(src, 'options.ini'), 'padrao')
    writeFileSync(join(dst, 'options.ini'), 'minhas opcoes')
    writeFileSync(join(src, 'larp.exe'), 'v2')
    writeFileSync(join(src, 'controls.ini'), 'novo controls')
    await cp(src, dst, { recursive: true, force: true, filter: makePreserveFilter(dst, ['data', 'options.ini', 'controls.ini']) })
    expect(readFileSync(join(dst, 'data', 'save.bin'), 'utf8')).toBe('MEU SAVE')
    expect(existsSync(join(dst, 'data', 'extra.bin'))).toBe(false)
    expect(readFileSync(join(dst, 'options.ini'), 'utf8')).toBe('minhas opcoes')
    expect(readFileSync(join(dst, 'larp.exe'), 'utf8')).toBe('v2')
    // primeira instalação: o arquivo não existia no destino, então vem da release
    expect(readFileSync(join(dst, 'controls.ini'), 'utf8')).toBe('novo controls')
  })
})

describe('detecção da placa de vídeo', () => {
  it('NVIDIA ganha de AMD integrada; sem marca conhecida = null', async () => {
    const { pickVendor, parseOverride, vendorIdsFromPnp, detectGpu } = await import('./gpu')
    expect(pickVendor([0x1002, 0x10de])).toBe('nvidia')
    expect(pickVendor([0x1002])).toBe('amd')
    expect(pickVendor([0x8086])).toBeNull()
    expect(pickVendor([])).toBeNull()
    expect(parseOverride('AMD')).toBe('amd')
    expect(parseOverride('intel')).toBeNull()
    expect(vendorIdsFromPnp(['ROOT/DISPLAY/0000', 'PCI/VEN_10DE&DEV_2F04&SUBSYS_1'])).toEqual([0x10de])
    expect(await detectGpu(async () => ({ gpuDevice: [{ vendorId: 0x1002 }] }), undefined)).toBe('amd')
    expect(await detectGpu(async () => { throw new Error('x') }, 'nvidia')).toBe('nvidia')
  })
  it('gpu no providers.json só aceita nvidia ou amd', () => {
    expect(parseProvidersConfig(ok({ gpu: 'amd' }))[0].gpu).toBe('amd')
    expect(parseProvidersConfig(ok())[0].gpu).toBeNull()
    expect(() => parseProvidersConfig(ok({ gpu: 'intel' }))).toThrow(/gpu/)
  })
})
