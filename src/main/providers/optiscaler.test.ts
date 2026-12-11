import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseProvidersConfig } from './config'
import { mapGithubReleases } from './releases'
import { applyOpti, optiConflicts, optiDest, planOpti, readOptiManifest, removeOpti, writeOptiManifest } from './optiscaler'

// os arquivos do Optiscaler_0.9.5-final.20261116.7z
const PACKAGE = [
  '!! README_EXTRACT ALL FILES TO GAME FOLDER !!.txt',
  'D3D12_Optiscaler/D3D12Core.dll',
  'Licenses/DirectX_LICENSE.txt',
  'Licenses/XeSS_LICENSE.txt',
  'OptiScaler.dll',
  'OptiScaler.ini',
  'amd_fidelityfx_dx12.dll',
  'fakenvapi.dll',
  'libxess.dll',
  'setup_linux.sh',
  'setup_windows.bat'
]

function makeDir(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'opti-'))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true })
    writeFileSync(join(root, f), text)
  }
  return root
}

function pkg(version: string, extra: string[] = []): string {
  return makeDir(Object.fromEntries([...PACKAGE, ...extra].map((f) => [f, `${version}:${f}`])))
}

describe('o que vai do pacote do OptiScaler para o port', () => {
  it('OptiScaler.dll vira dxgi.dll; scripts de instalação e leia-me ficam de fora; licenças numa pasta própria', () => {
    expect(optiDest('OptiScaler.dll')).toBe('dxgi.dll')
    expect(optiDest('OptiScaler.ini')).toBe('OptiScaler.ini')
    expect(optiDest('setup_windows.bat')).toBeNull()
    expect(optiDest('setup_linux.sh')).toBeNull()
    expect(optiDest('!! README_EXTRACT ALL FILES TO GAME FOLDER !!.txt')).toBeNull()
    expect(optiDest('Licenses/XeSS_LICENSE.txt')).toBe('OptiScaler-licenses/XeSS_LICENSE.txt')
    expect(optiDest('D3D12_Optiscaler/D3D12Core.dll')).toBe('D3D12_Optiscaler/D3D12Core.dll')
    expect(optiDest('../fora.dll')).toBeNull()
  })
  it('sem o OptiScaler.dll na raiz não é o pacote', () => {
    expect(planOpti(['x/OptiScaler.dll', 'OptiScaler.ini'])).toBeNull()
    expect(planOpti(PACKAGE)?.map((f) => f.dest)).toEqual([
      'D3D12_Optiscaler/D3D12Core.dll',
      'OptiScaler-licenses/DirectX_LICENSE.txt',
      'OptiScaler-licenses/XeSS_LICENSE.txt',
      'dxgi.dll',
      'OptiScaler.ini',
      'amd_fidelityfx_dx12.dll',
      'fakenvapi.dll',
      'libxess.dll'
    ])
  })
})

describe('arquivos do port que o OptiScaler sobrescreveria', () => {
  const plan = planOpti(PACKAGE)!
  it('recusa sobrescrever um arquivo do port (ex.: um dxgi.dll que não é o OptiScaler)', () => {
    expect(optiConflicts(plan, (f) => f === 'dxgi.dll' || f === 'libxess.dll', [], false)).toEqual(['dxgi.dll', 'libxess.dll'])
  })
  it('os que a instalação anterior pôs e o OptiScaler.ini não contam', () => {
    expect(optiConflicts(plan, () => true, plan.map((f) => f.dest.toUpperCase()), false)).toEqual([])
    expect(optiConflicts(plan, (f) => f === 'OptiScaler.ini', [], false)).toEqual([])
  })
  it('instalado à mão: troca os arquivos do próprio pacote', () => {
    expect(optiConflicts(plan, () => true, [], true)).toEqual([])
  })
})

describe('instalar, atualizar e remover', () => {
  it('põe o pacote, mantém o OptiScaler.ini do jogador ao atualizar e tira o que a versão nova não traz', async () => {
    const port = makeDir({ 'vodka.exe': 'port', 'licenses/LICENSE.txt': 'port' })
    const v1 = pkg('v1', ['old_only.dll'])
    const files1 = await applyOpti(v1, port, planOpti(readAll(v1))!, [])
    expect(readFileSync(join(port, 'dxgi.dll'), 'utf8')).toBe('v1:OptiScaler.dll')
    expect(existsSync(join(port, 'setup_windows.bat'))).toBe(false)
    expect(existsSync(join(port, 'OptiScaler.dll'))).toBe(false)
    expect(files1).toContain('old_only.dll')

    writeFileSync(join(port, 'OptiScaler.ini'), 'minhas escolhas')
    const v2 = pkg('v2')
    const files2 = await applyOpti(v2, port, planOpti(readAll(v2))!, files1)
    expect(readFileSync(join(port, 'dxgi.dll'), 'utf8')).toBe('v2:OptiScaler.dll')
    expect(readFileSync(join(port, 'OptiScaler.ini'), 'utf8')).toBe('minhas escolhas')
    expect(existsSync(join(port, 'old_only.dll'))).toBe(false)

    writeFileSync(join(port, 'OptiScaler.log'), 'log')
    await removeOpti(port, files2)
    // só sobra o que era do port; as pastas do OptiScaler saem, a "licenses" do port fica
    expect(readdirSync(port).sort()).toEqual(['licenses', 'vodka.exe'])
    expect(readdirSync(join(port, 'licenses'))).toEqual(['LICENSE.txt'])
  })
  it('numa pasta do port (bin do Clancy) e sem sair dela', async () => {
    const port = makeDir({ 'bin/clancy.exe': 'port', 'fora.dll': 'port' })
    const bin = join(port, 'bin')
    const files = await applyOpti(pkg('v1'), bin, planOpti(PACKAGE)!, ['../fora.dll'])
    expect(existsSync(join(bin, 'dxgi.dll'))).toBe(true)
    await removeOpti(bin, [...files, '../fora.dll'])
    expect(readdirSync(bin)).toEqual(['clancy.exe'])
    expect(existsSync(join(port, 'fora.dll'))).toBe(true)
  })
  it('manifesto: grava, lê e ignora arquivo estragado', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'opti-m-'))
    const file = join(dir, 'x', 'vodka.optiscaler.json')
    await writeOptiManifest(file, { tag: 'v0.9.5', publishedAt: '2026-11-16T19:17:35Z', files: ['dxgi.dll'] })
    expect(readOptiManifest(file)).toEqual({ tag: 'v0.9.5', publishedAt: '2026-11-16T19:17:35Z', files: ['dxgi.dll'] })
    writeFileSync(file, '{ estragado')
    expect(readOptiManifest(file)).toBeNull()
    expect(readOptiManifest(join(dir, 'nao-existe.json'))).toBeNull()
  })
})

describe('providers.json: "optiscaler"', () => {
  const ok = (v: unknown): string => JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/repo', play: 'a.exe', optiscaler: v }] })
  it('pasta relativa ao port; "." é a própria; sem o campo, o port não oferece', () => {
    expect(parseProvidersConfig(ok('.'))[0].optiscaler).toBe('')
    expect(parseProvidersConfig(ok('bin\\')).at(0)?.optiscaler).toBe('bin')
    expect(parseProvidersConfig(ok('./bin/x64'))[0].optiscaler).toBe('bin/x64')
    expect(parseProvidersConfig(ok(undefined))[0].optiscaler).toBeNull()
    for (const bad of ['../fora', 'C:\\Jogos', '/bin', '{port}/bin', 'bin/../..']) expect(() => parseProvidersConfig(ok(bad))).toThrow(/optiscaler/)
  })
  it('no providers.json real: VODKA ao lado do vodka.exe, Clancy no bin', () => {
    const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    expect(real.find((p) => p.id === 'vodka')?.optiscaler).toBe('')
    expect(real.find((p) => p.id === 'clancy')?.optiscaler).toBe('bin')
  })
})

describe('SHA-256 que o GitHub lista para o arquivo', () => {
  it('lê o "digest" e ignora o que não é sha256', () => {
    const hash = '77e3ed76bed04e1fb32bacb5a72799ff172f3da22ed5231c0cf3e84fe6761662'
    const [r] = mapGithubReleases([
      {
        tag_name: 'v0.9.5',
        published_at: '2026-11-16T19:17:35Z',
        assets: [
          { name: 'a.7z', browser_download_url: 'u', size: 1, digest: `sha256:${hash.toUpperCase()}` },
          { name: 'b.7z', browser_download_url: 'u', size: 1, digest: 'md5:abc' },
          { name: 'c.7z', browser_download_url: 'u', size: 1 }
        ]
      }
    ])
    expect(r.assets.map((a) => a.digest)).toEqual([hash, undefined, undefined])
  })
})

function readAll(root: string, base = root): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? readAll(join(root, e.name), base) : [join(root, e.name).slice(base.length + 1).replaceAll('\\', '/')]
  )
}
