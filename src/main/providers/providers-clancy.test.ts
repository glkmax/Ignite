import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'
import { setIniKeys, setIniText } from './ini'
import { makePreserveFilter } from './extract'

// o providers.json que vai no launcher, não um exemplo
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const clancy = real.find((p) => p.id === 'clancy')!

describe('provider Clancy (providers.json real)', () => {
  it('pega o zip da release, não o .sha256', () => {
    // nomes reais das releases de ka1qux/clancy-larp (dez/2026)
    expect(matchAsset(clancy.asset, 'Clancy-1.6.2.zip')).toBe(true)
    expect(matchAsset(clancy.asset, 'Clancy-1.6.2.zip.sha256')).toBe(false)
  })
  it('joga pelo launcher próprio e só pede o shader heap em NVIDIA, uma vez, como admin', () => {
    expect(clancy.play).toHaveLength(3) // launcher do Clancy + jogar direto (como o PLAY dele) em Series X e Series S
    expect(clancy.play[0].run).toBe('{port}/Clancy Launcher.exe')
    expect(clancy.setup).toEqual([
      expect.objectContaining({ ini: { format: 'ini', file: '{port}/launcher.ini', set: { game_dir: '{game}' } }, run: '' }),
      expect.objectContaining({ run: '{port}/bin/clancy.exe', args: ['nv-profile', '--mb', '2048'], gpu: 'nvidia', admin: true, optional: true, once: true })
    ])
  })
  it('atualização mantém launcher.ini, saves (data), cache e logs; troca o resto', async () => {
    const root = mkdtempSync(join(tmpdir(), 'clancy-'))
    const port = join(root, 'port')
    const nova = join(root, 'nova')
    for (const d of ['data/7952987A', 'cache/shaders', 'bin']) mkdirSync(join(port, d), { recursive: true })
    writeFileSync(join(port, 'launcher.ini'), 'game_dir = D:\Jogo\n')
    writeFileSync(join(port, 'data/7952987A/save.bin'), 'meu save')
    writeFileSync(join(port, 'cache/shaders/a.bin'), 'cache antigo')
    writeFileSync(join(port, 'bin/clancy.exe'), 'v1.6.1')
    for (const d of ['data', 'cache', 'bin']) mkdirSync(join(nova, d), { recursive: true })
    writeFileSync(join(nova, 'launcher.ini'), 'padrão da versão nova')
    writeFileSync(join(nova, 'data/LEIA.txt'), 'novo')
    writeFileSync(join(nova, 'bin/clancy.exe'), 'v1.6.2')
    await cp(nova, port, { recursive: true, force: true, filter: makePreserveFilter(port, clancy.preserve) })
    expect(readFileSync(join(port, 'launcher.ini'), 'utf8')).toBe('game_dir = D:\Jogo\n')
    expect(readFileSync(join(port, 'data/7952987A/save.bin'), 'utf8')).toBe('meu save')
    expect(readFileSync(join(port, 'cache/shaders/a.bin'), 'utf8')).toBe('cache antigo')
    expect(readFileSync(join(port, 'bin/clancy.exe'), 'utf8')).toBe('v1.6.2')
  })
})

describe('game_dir no launcher.ini', () => {
  const ctx = { game: 'D:\GTA6\Jogo', exe: 'D:\GTA6\Jogo\g.exe', port: 'C:\ports\clancy', ports: 'C:\ports', appdata: 'C:\\Users\\eu\\AppData\\Roaming', localappdata: 'C:\\Users\\eu\\AppData\\Local' }
  it('antes de jogar, aponta o launcher do Clancy para a pasta do jogo', () => {
    expect(clancy.beforePlay.map((a) => expandAction(a, ctx).ini)).toEqual([{ format: 'ini', file: 'C:\ports\clancy/launcher.ini', set: { game_dir: 'D:\GTA6\Jogo' } }])
  })
  it('troca só o valor, mantém comentário, outras chaves e CRLF', () => {
    const ini = '; Clancy launcher settings\r\nui_language = \r\ngame_dir = \r\nconsole = series-x\r\n'
    expect(setIniText(ini, { game_dir: 'D:\GTA6\Jogo' })).toBe('; Clancy launcher settings\r\nui_language = \r\ngame_dir = D:\GTA6\Jogo\r\nconsole = series-x\r\n')
  })
  it('chave ausente entra antes da primeira seção; arquivo novo é criado', () => {
    expect(setIniText('a = 1\n[x]\ngame_dir = errado\n', { game_dir: 'D:\J' })).toBe('a = 1\ngame_dir = D:\J\n[x]\ngame_dir = errado\n')
    expect(setIniText('', { game_dir: 'D:\J' })).toBe('game_dir = D:\J\r\n')
    expect(setIniText('\uFEFFgame_dir=old', { game_dir: 'novo' })).toBe('\uFEFFgame_dir=novo')
  })
  it('grava no arquivo de verdade', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ini-'))
    const f = join(dir, 'launcher.ini')
    writeFileSync(f, 'game_dir = \r\nframe_rate = 60\r\n')
    await setIniKeys(f, { game_dir: 'D:\GTA6\Jogo' })
    expect(readFileSync(f, 'utf8')).toBe('game_dir = D:\GTA6\Jogo\r\nframe_rate = 60\r\n')
    await setIniKeys(join(dir, 'novo', 'launcher.ini'), { game_dir: 'X' })
    expect(readFileSync(join(dir, 'novo', 'launcher.ini'), 'utf8')).toBe('game_dir = X\r\n')
  })
  it('ini só em setup/beforePlay, e nunca junto de run', () => {
    const base = { id: 'c', name: 'C', repo: 'a/b' }
    expect(() => parseProvidersConfig(JSON.stringify([{ ...base, play: { ini: 'x.ini', set: { a: '1' } } }]))).toThrow(/só vale em setup e beforePlay/)
    expect(() => parseProvidersConfig(JSON.stringify([{ ...base, play: 'y.exe', setup: { ini: 'x.ini', run: 'z.exe', set: { a: '1' } } }]))).toThrow(/só um entre/)
    expect(() => parseProvidersConfig(JSON.stringify([{ ...base, play: 'y.exe', setup: { ini: 'x.ini' } }]))).toThrow(/set/)
  })
})
