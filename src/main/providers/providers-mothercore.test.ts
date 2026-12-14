import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'
import { isArchiveName } from './extract'
import { setIniKeys } from './ini'

// o providers.json que vai no launcher, não um exemplo
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const mc = real.find((p) => p.id === 'mothercore')!
const ctx = { game: 'D:\\Jogos\\GTA VI', exe: 'D:\\Jogos\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\mothercore', ports: 'D:\\Ports', appdata: 'C:\\Users\\eu\\AppData\\Roaming', localappdata: 'C:\\Users\\eu\\AppData\\Local' }

describe('provider MotherCore (providers.json real)', () => {
  it('serve em qualquer placa e baixa o mothercore.exe solto da release do GitHub', () => {
    expect(mc.gpu).toBeNull()
    expect(mc.sources.map((s) => s.key)).toEqual(['motherforge/mothercore'])
    expect(matchAsset(mc.asset, 'mothercore.exe')).toBe(true)
    // não é pacote: vai para a pasta do port como está, com o nome da release
    expect(isArchiveName('mothercore.exe')).toBe(false)
  })

  it('o launcher dele (o próprio exe sem argumentos) abre já apontado para o jogo', async () => {
    expect(mc.play).toHaveLength(1)
    expect(mc.play[0].run).toBe('{port}/mothercore.exe')
    expect(mc.play[0].args).toEqual([])
    const step = expandAction(mc.beforePlay[0], ctx)
    expect(step.ini?.file).toBe('D:\\Ports\\mothercore/launcher.ini')
    const dir = mkdtempSync(join(tmpdir(), 'mothercore-'))
    const file = join(dir, 'launcher.ini')
    writeFileSync(file, 'game_dir = C:\\outro\r\nconsole = series-s\r\n')
    await setIniKeys(file, step.ini!.set)
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('game_dir = D:\\Jogos\\GTA VI')
    expect(text).toContain('console = series-s')
  })

  it('o perfil de shader heap da NVIDIA roda uma vez, como admin, e pode ser recusado', () => {
    const nv = mc.setup.find((s) => s.args.includes('nv-profile'))!
    expect(expandAction(nv, ctx).run).toBe('D:\\Ports\\mothercore/mothercore.exe')
    expect(nv).toMatchObject({ args: ['nv-profile', '--mb', '2048'], gpu: 'nvidia', admin: true, optional: true, once: true })
  })

  it('atualizar não apaga escolhas, saves, cache nem os runtimes que o launcher dele baixou', () => {
    for (const keep of ['launcher.ini', 'data', 'cache', 'D3D12', 'dlss', 'fsr', 'streamline']) expect(mc.preserve).toContain(keep)
    expect(mc.saves).toBe('{port}/data/7952987A/saves')
  })
})
