import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'
import { isArchiveName } from './extract'
import { setJsonText } from './ini'

// o providers.json que vai no launcher, não um exemplo
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const vb = real.find((p) => p.id === 'victory-bogdy')!
const ctx = { game: 'D:\\Jogos\\GTA VI', exe: 'D:\\Jogos\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\victory-bogdy', ports: 'D:\\Ports', appdata: 'C:\\Users\\eu\\AppData\\Roaming', localappdata: 'C:\\Users\\eu\\AppData\\Local' }

describe('provider VIctory Bogdy (providers.json real)', () => {
  it('serve em qualquer placa e baixa só o launcher solto da release do GTAHub', () => {
    expect(vb.gpu).toBeNull()
    expect(vb.sources.map((s) => s.key)).toEqual(['git.gtahub.st/ByBogdy/victory-bogdy'])
    expect(matchAsset(vb.asset, 'VIctory-Bogdy-Launcher.exe')).toBe(true)
    // as releases do runtime (v2.4.0) vêm em partes .zip.00N e um victory-amd.exe: não são o launcher
    for (const other of ['victory-bogdy-v2.4.0-windows-x64-x86-64-v3.zip.001', 'victory-amd.exe', 'NVIDIA-DLSS-Streamline-2.14.16.zip.001']) {
      expect(matchAsset(vb.asset, other)).toBe(false)
    }
    expect(isArchiveName('VIctory-Bogdy-Launcher.exe')).toBe(false)
  })

  it('o launcher dele abre já apontado para o jogo (game_dir no config.json em %LOCALAPPDATA%)', () => {
    expect(vb.play).toHaveLength(1)
    expect(vb.play[0].run).toBe('{port}/VIctory-Bogdy-Launcher.exe')
    expect(vb.play[0].args).toEqual([])
    for (const step of [vb.setup[0], vb.beforePlay[0]]) {
      const e = expandAction(step, ctx)
      expect(e.ini?.format).toBe('json')
      expect(e.ini?.file).toBe('C:\\Users\\eu\\AppData\\Local/VIctoryBogdy/launcher/config.json')
      expect(e.ini?.set).toEqual({ game_dir: 'D:\\Jogos\\GTA VI' })
    }
    // as outras escolhas do launcher dele ficam como estão
    const before = JSON.stringify({ game_dir: 'C:\\outro', selected: 'v2.4.0', ray_tracing: true })
    const after = JSON.parse(setJsonText(before, expandAction(vb.beforePlay[0], ctx).ini!.set))
    expect(after).toEqual({ game_dir: 'D:\\Jogos\\GTA VI', selected: 'v2.4.0', ray_tracing: true })
  })

  it('saves e menu F1 ficam em %LOCALAPPDATA%\\VIctoryBogdy, e storage viaja junto com os saves', () => {
    expect(vb.saves).toBe('{localappdata}/VIctoryBogdy/data/7952987A/saves')
    expect(vb.savesWith).toEqual(['storage'])
    expect(vb.graphics).toBe('{localappdata}/VIctoryBogdy/data/7952987A/settings.ini')
  })

  it('estatísticas pelo id do build: o PortWatch publica sem repositório e o actiVIty guarda o GitHub antigo (451)', () => {
    expect(vb.portwatch).toBe('victory-bogdy')
    expect(vb.activity).toBe('victory-bogdy')
  })
})
