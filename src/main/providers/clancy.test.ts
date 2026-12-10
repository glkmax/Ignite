import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ClancySettings, clancyArguments, environment, exposure, layerAt, menuChoices, prepareClancyStart, setIniValues, streamBudget, titleId } from './clancy'

/** Pasta de port de mentira, com as DLLs pedidas em bin/. */
function port(dlls: { fsr?: boolean; dlss?: boolean; xess?: boolean } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'clancy-'))
  const put = (...p: string[]): void => {
    mkdirSync(join(dir, 'bin', ...p.slice(0, -1)), { recursive: true })
    writeFileSync(join(dir, 'bin', ...p), '')
  }
  put('clancy.exe')
  if (dlls.fsr) put('fsr', 'amd_fidelityfx_loader_dx12.dll')
  if (dlls.dlss) put('dlss', 'nvngx_dlss.dll')
  if (dlls.xess) {
    put('xess', 'libxess_fg.dll')
    put('xess', 'libxell.dll')
  }
  return dir
}

const get = (e: [string, string][], k: string): string | undefined => e.find(([n]) => n === k)?.[1]

describe('launcher.ini do Clancy', () => {
  it('lê chaves conhecidas, ignora as outras e usa o padrão nas que faltam', () => {
    const s = ClancySettings.parse('\uFEFF; comment\r\ngame_dir = D:\\Games\\x \r\nupscaler=dlss quality\nbogus = 1\nKEY = 2\n')
    expect(s.get('game_dir')).toBe('D:\\Games\\x')
    expect(s.get('upscaler')).toBe('dlss quality')
    expect(s.get('console')).toBe('series-x')
    expect(s.get('bogus')).toBe('')
  })
})

describe('PLAY do Clancy (porte do play.rs)', () => {
  it('exposição vai para o passo mais próximo do menu', () => {
    expect(exposure('0')).toBe('default')
    expect(exposure('0.1')).toBe('default')
    expect(exposure('0.3')).toBe('+0.25')
    expect(exposure('-1.2')).toBe('-1.0')
    expect(exposure('5')).toBe('+2.0')
    expect(exposure('x')).toBe('default')
  })
  it('DLSS sem a DLL vira o mesmo modo pelo FSR; sem FSR, desligado', () => {
    const s = ClancySettings.parse('upscaler = dlss quality\nframe_generation = dlss 2x')
    const fsr = menuChoices(s, layerAt(port({ fsr: true }))).file
    expect(fsr).toContainEqual(['upscaler', 'fsr'])
    expect(fsr).toContainEqual(['upscaler_mode', 'quality'])
    const nada = menuChoices(s, layerAt(port())).file
    expect(nada).toContainEqual(['upscaler', 'off'])
    expect(nada).toContainEqual(['frame_generation', 'off'])
    const dlss = menuChoices(s, layerAt(port({ dlss: true }))).file
    expect(dlss).toEqual(expect.arrayContaining([['upscaler', 'dlss'], ['frame_generator', 'dlss'], ['frame_generation', '2x']]))
  })
  it('.ini: troca a última linha da chave e mantém o resto', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clancy-ini-'))
    const f = join(dir, 'a', 'settings.ini')
    mkdirSync(join(dir, 'a'))
    writeFileSync(f, '; topo\nupscaler = off\nUPSCALER = fsr\nkeep = 1\n')
    setIniValues(f, [
      ['upscaler', 'dlss'],
      ['novo', 'x']
    ])
    expect(readFileSync(f, 'utf8')).toBe('; topo\r\nupscaler = off\r\nupscaler = dlss\r\nkeep = 1\r\nnovo = x\r\n')
  })
  it('frame generation da Intel só por variável, e só com as DLLs', () => {
    const s = ClancySettings.parse('frame_generation = xess 3x')
    expect(get(environment(s, layerAt(port()), true, 's'), 'CLANCY_XESS_FG')).toBeUndefined()
    const l = layerAt(port({ xess: true }))
    const e = environment(s, l, true, 's')
    expect(get(e, 'CLANCY_XESS_FG')).toBe('3')
    expect(get(e, 'CLANCY_XESS_PATH')).toBe(join(l.bin, 'xess'))
  })
  it('weather fix só quando ligado; extra vem por último e substitui', () => {
    const l = layerAt(port())
    expect(get(environment(new ClancySettings(), l, true, 's'), 'CLANCY_WEATHER_FIX')).toBeUndefined()
    expect(get(environment(ClancySettings.parse('weather_fix = on'), l, true, 's'), 'CLANCY_WEATHER_FIX')).toBe('1')
    const s = ClancySettings.parse('game_dir = D:\\G\nextra = clancy_audio_lock=1; CLANCY_X = y ;bad=1; CLANCY_=z')
    const e = environment(s, l, true, 's')
    expect(get(e, 'CLANCY_GAME_DIR')).toBe('D:\\G')
    expect(get(e, 'CLANCY_AUDIO_LOCK')).toBe('1')
    expect(get(e, 'CLANCY_X')).toBe('y')
    expect(get(e, 'CLANCY_MNK')).toBe('1')
    expect(e.filter(([n]) => n.toUpperCase() === 'CLANCY_AUDIO_LOCK')).toHaveLength(1)
    expect(get(e, 'BAD')).toBeUndefined()
  })
  it('sem TitleId as escolhas vão por variável', () => {
    const s = ClancySettings.parse('upscaler = fsr balanced\nhdr = on\nresolution = 1920x1080')
    const e = environment(s, layerAt(port({ fsr: true })), false, 's')
    expect(get(e, 'CLANCY_UPSCALER')).toBe('fsr')
    expect(get(e, 'CLANCY_UPSCALER_SCALE')).toBe('0.58')
    expect(get(e, 'CLANCY_HDR')).toBe('1')
    expect(get(e, 'CLANCY_RESOLUTION')).toBe('1920x1080')
    expect(get(e, 'CLANCY_LANGUAGE')).toBeUndefined() // "default" não vai
  })
  it('linha de comando: console do botão (ou do ini) e orçamento de 2000 a 16000 MB', () => {
    const s = ClancySettings.parse('game_dir = D:\\G \nconsole = series-s\nstream_budget = 2800')
    expect(clancyArguments(s, 'series-x')).toEqual(['run', join('D:\\G', 'game_scarlett_master.exe'), '--execute', '--console', 'series-x', '--stream-budget', '2800'])
    expect(clancyArguments(s, null)[4]).toBe('series-s')
    expect(streamBudget('1500')).toBeNull()
    expect(streamBudget('default')).toBeNull()
    expect(streamBudget('16000')).toBe(16000)
  })
})

describe('prepareClancyStart', () => {
  it('com TitleId grava settings.ini e menu_style.ini em data/<id>; variáveis apontam para o port', () => {
    const game = mkdtempSync(join(tmpdir(), 'jogo-'))
    writeFileSync(join(game, 'MicrosoftGame.config'), '<Game><TitleId> 7952987a </TitleId></Game>')
    expect(titleId(game)).toBe('7952987A')
    const dir = port({ fsr: true })
    writeFileSync(join(dir, 'launcher.ini'), `game_dir = ${game}\r\nupscaler = fsr quality\r\nhdr = on\r\nskip_intro = on\r\n`)
    const start = prepareClancyStart(dir, 'series-s')
    expect(start.exe).toBe(join(dir, 'bin', 'clancy.exe'))
    expect(start.cwd).toBe(dir)
    expect(start.args).toEqual(['run', join(game, 'game_scarlett_master.exe'), '--execute', '--console', 'series-s'])
    expect(start.env).toMatchObject({
      CLANCY_GAME_DIR: game,
      CLANCY_DATA_DIR: join(dir, 'data'),
      CLANCY_CACHE_DIR: join(dir, 'cache'),
      CLANCY_SKIP_INTRO: '1',
      CLANCY_FSR_PATH: join(dir, 'bin', 'fsr')
    })
    expect(start.env.CLANCY_UPSCALER).toBeUndefined() // foi para o settings.ini
    const settings = readFileSync(join(dir, 'data', '7952987A', 'settings.ini'), 'utf8')
    expect(settings).toContain('upscaler = fsr\r\nupscaler_mode = quality\r\n')
    expect(readFileSync(join(dir, 'data', '7952987A', 'menu_style.ini'), 'utf8')).toContain('output = 1\r\n')
    expect(start.logs.err).toBe(join(dir, 'logs', 'play.log'))
  })
})
