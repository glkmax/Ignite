import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ReleaseInfo } from '../providers/releases'
import { applyPowerShellArgs, applyScript, compareVersions, parseApplyResult, pickUpdate, tagFromReleaseUrl, webRelease } from './plan'

const rel = (tag: string, names: string[], prerelease = false): ReleaseInfo => ({
  tag,
  name: tag,
  publishedAt: '2026-12-10T00:00:00Z',
  prerelease,
  notes: '',
  url: `https://github.com/glkmax/Ignite/releases/tag/${tag}`,
  assets: names.map((n) => ({ name: n, url: `https://github.com/x/${n}`, size: 100 }))
})

describe('versões', () => {
  it('compara como semver', () => {
    expect(compareVersions('0.2.0', '0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('v1.10.0', '1.9.0')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.0.0', '1.0.0-beta.2')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0-beta.10', '1.0.0-beta.2')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0-alpha', '1.0.0-beta')).toBeLessThan(0)
    expect(compareVersions('lixo', '0.0.1')).toBeLessThan(0)
  })
})

describe('qual release instalar', () => {
  const zip = (v: string): string => `IgniteLauncher-${v}-win-x64.zip`
  it('a estável mais nova que a atual, com o zip do launcher', () => {
    const list = [rel('v0.4.0-beta.1', [zip('0.4.0-beta.1')], true), rel('v0.3.0', [zip('0.3.0')]), rel('v0.2.0', [zip('0.2.0')]), rel('v0.1.0', [zip('0.1.0')])]
    const p = pickUpdate(list, '0.1.0')
    expect(p?.version).toBe('0.3.0')
    expect(p?.asset.name).toBe(zip('0.3.0'))
  })
  it('nada quando a atual já é a mais nova, ou a release não tem o zip', () => {
    expect(pickUpdate([rel('v0.1.0', [zip('0.1.0')])], '0.1.0')).toBeNull()
    expect(pickUpdate([rel('v0.2.0', ['IgniteLauncher-0.2.0-win-x64.7z', 'notas.txt'])], '0.1.0')).toBeNull()
    expect(pickUpdate([rel('nightly', [zip('x')])], '0.1.0')).toBeNull()
  })
  it('ignora a ordem da lista', () => {
    expect(pickUpdate([rel('v0.2.0', [zip('0.2.0')]), rel('v0.10.0', [zip('0.10.0')])], '0.1.0')?.version).toBe('0.10.0')
  })
})

describe('sem a API (GitHub limitou as consultas)', () => {
  it('a tag vem da página releases/latest; o zip e a soma, dos nomes de sempre', () => {
    expect(tagFromReleaseUrl('https://github.com/glkmax/Ignite/releases/tag/v1.0.3', 'glkmax/Ignite')).toBe('v1.0.3')
    // sem release ainda: o GitHub manda para a lista
    expect(tagFromReleaseUrl('https://github.com/glkmax/Ignite/releases', 'glkmax/Ignite')).toBeNull()
    expect(tagFromReleaseUrl('https://github.com/outro/Ignite/releases/tag/v9.0.0', 'glkmax/Ignite')).toBeNull()
    const r = webRelease('glkmax/Ignite', 'v1.0.3')
    const p = pickUpdate([r], '1.0.2')
    expect(p?.version).toBe('1.0.3')
    expect(p?.asset.url).toBe('https://github.com/glkmax/Ignite/releases/download/v1.0.3/IgniteLauncher-1.0.3-win-x64.zip')
    expect(r.assets[1].name).toBe('IgniteLauncher-1.0.3-win-x64.zip.sha256')
    expect(pickUpdate([r], '1.0.3')).toBeNull()
  })
})

describe('resultado da troca', () => {
  it('lê o JSON do PowerShell (com ou sem BOM) e recusa lixo', () => {
    expect(parseApplyResult('﻿{"ok":true,"code":1,"from":"0.1.0","to":"0.2.0"}')).toEqual({ ok: true, code: 1, from: '0.1.0', to: '0.2.0' })
    expect(parseApplyResult('{"ok":"sim"}')).toBeNull()
    expect(parseApplyResult('nada')).toBeNull()
  })
})

describe('script que troca os arquivos', () => {
  it('espera o processo sair, copia a versão nova por cima e não mexe em data\\', async () => {
    // caminho com espaço, aspas simples, & e acento: tem que chegar intacto ao script
    const root = join(mkdtempSync(join(tmpdir(), 'ignite-apply-')), "pasta d'Érik & cia")
    const staging = join(root, 'update', 'staging')
    const src = join(staging, 'pacote')
    const dst = join(root, 'Ignite')
    mkdirSync(join(src, 'resources'), { recursive: true })
    mkdirSync(join(dst, 'resources'), { recursive: true })
    mkdirSync(join(dst, 'data'), { recursive: true })
    writeFileSync(join(src, 'IgniteLauncher.exe'), 'novo')
    writeFileSync(join(src, 'resources', 'app.asar'), 'novo asar')
    writeFileSync(join(dst, 'IgniteLauncher.exe'), 'velho')
    writeFileSync(join(dst, 'resources', 'app.asar'), 'velho asar')
    writeFileSync(join(dst, 'data', 'launcher-state.json'), '{"meu":"estado"}')
    const result = join(root, 'update', 'result.json')

    // um processo que fica vivo um pouco: o script tem que esperar ele sair antes de copiar
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1500)'])
    const args = applyPowerShellArgs({ pid: holder.pid!, src, staging, dst, exe: join(dst, 'IgniteLauncher.exe'), result, from: '0.1.0', to: '0.2.0', relaunch: false })
    const started = Date.now()
    const r = spawnSync('powershell.exe', args, { encoding: 'utf8', timeout: 60_000 })
    expect(r.status, r.stderr).toBe(0)
    expect(Date.now() - started).toBeGreaterThan(1000) // esperou o processo
    expect(readFileSync(join(dst, 'IgniteLauncher.exe'), 'utf8')).toBe('novo')
    expect(readFileSync(join(dst, 'resources', 'app.asar'), 'utf8')).toBe('novo asar')
    expect(readFileSync(join(dst, 'data', 'launcher-state.json'), 'utf8')).toBe('{"meu":"estado"}')
    expect(parseApplyResult(readFileSync(result, 'utf8'))).toMatchObject({ ok: true, from: '0.1.0', to: '0.2.0' })
    expect(existsSync(staging)).toBe(false)
  }, 60_000)
  it('valores com aspas simples viram texto literal do PowerShell', () => {
    const s = applyScript({ pid: 1, src: "C:\\a'b", staging: 's', dst: 'd', exe: 'e', result: 'r', from: '1', to: '2', relaunch: true })
    expect(s).toContain("$Src = 'C:\\a''b'")
    expect(s).toContain('$Relaunch = 1')
  })
})
