import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ClancyChoiceError,
  ClancySettings,
  clancyArguments,
  clancyLauncherOptions,
  environment,
  exposure,
  frameGenerationChoices,
  frameRate,
  joinFrameGeneration,
  layerAt,
  menuChoices,
  prepareClancyStart,
  rtxSeries,
  setClancyLauncherOption,
  setIniValues,
  splitFrameGeneration,
  streamBudget,
  titleId,
  ultraValues,
  upscalerForConsole
} from './clancy'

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
  it('asks for the Store add-ons the launcher.ini turns on, plus its extra IDs', () => {
    const l = layerAt(port())
    expect(get(environment(new ClancySettings(), l, true, 's'), 'CLANCY_OWNED')).toBeUndefined()
    const s = ClancySettings.parse('store_ultimate = on\nstore_vice_city = on\nstore_owned = 9P1234567890, 9pn4llbr8rch')
    expect(get(environment(s, l, true, 's'), 'CLANCY_OWNED')).toBe('9PN4LLBR8RCH,9PLVSSH8849X,9P1234567890')
    expect(get(environment(ClancySettings.parse('store_vice_city = on'), l, true, 's'), 'CLANCY_OWNED')).toBe('9PLVSSH8849X')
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
    expect(get(e, 'CLANCY_MNK')).toBeUndefined() // 1.7.5: o mouse fica no F10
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

  it('aba Gráficos: mostra o que o jogo usa (XeSS por variável) e troca a escolha no launcher.ini', () => {
    const dir = port({ fsr: true, dlss: true })
    for (const f of ['libxess_fg.dll', 'libxell.dll']) {
      mkdirSync(join(dir, 'bin', 'xess'), { recursive: true })
      writeFileSync(join(dir, 'bin', 'xess', f), '')
    }
    const ini = join(dir, 'launcher.ini')
    writeFileSync(ini, '; Clancy launcher settings\r\nupscaler = dlss quality\r\nframe_generation = xess 2x\r\nvsync = off\r\nextra = \r\n')
    const cat = { upscaler_sharpening: ['off', '0.5'] }
    let o = clancyLauncherOptions(dir, cat)
    expect(o.upscaler).toEqual({ value: 'dlss', values: ['off', 'dlss', 'fsr'] })
    expect(o.upscaler_mode.value).toBe('quality')
    expect(o.frame_generator).toBeUndefined() // vai junto na geração de quadros, como no Clancy Launcher
    // RTX 5070: o DLSS até 4x; o XeSS só 2x fora da Intel
    const rtx50 = { nvidia: true, rtx: 5, intelMfg: false }
    o = clancyLauncherOptions(dir, cat, { hardware: rtx50 })
    expect(o.frame_generation).toEqual({
      value: 'xess 2x',
      values: ['off', 'fsr 2x', 'mvfg 2x', 'mvfg 3x', 'mvfg 4x', 'dlss 2x', 'dlss 3x', 'dlss 4x', 'xess 2x']
    })
    // trocas pela aba viram as escolhas do Clancy Launcher
    setClancyLauncherOption(dir, 'upscaler_mode', 'balanced')
    setClancyLauncherOption(dir, 'frame_generation', 'dlss 3x')
    setClancyLauncherOption(dir, 'vsync', 'on')
    const text = readFileSync(ini, 'utf8')
    expect(text).toContain('upscaler = dlss balanced\r\n')
    expect(text).toContain('frame_generation = dlss 3x\r\n')
    expect(text).toContain('vsync = on\r\n')
    expect(text.startsWith('; Clancy launcher settings\r\n')).toBe(true) // o resto fica
    o = clancyLauncherOptions(dir, cat, { hardware: rtx50 })
    expect([o.frame_generation.value, o.vsync.value]).toEqual(['dlss 3x', 'on'])
    // numa RTX 40 a lista só tem o DLSS 2x, mas a escolha gravada continua aparecendo
    expect(clancyLauncherOptions(dir, cat, { hardware: { nvidia: true, rtx: 4, intelMfg: false } }).frame_generation.values.slice(-3)).toEqual(['dlss 2x', 'xess 2x', 'dlss 3x'])
    // perfil de outro port manda só o fator: fica o gerador de agora
    setClancyLauncherOption(dir, 'frame_generation', '4x')
    expect(readFileSync(ini, 'utf8')).toContain('frame_generation = dlss 4x\r\n')
    setClancyLauncherOption(dir, 'frame_generator', 'fsr') // o FSR só faz 2x
    expect(readFileSync(ini, 'utf8')).toContain('frame_generation = fsr 2x\r\n')
    expect(() => setClancyLauncherOption(dir, 'frame_generation', 'fsr 3x')).toThrow(ClancyChoiceError)
    // upscaler desligado: o modo fica sem uso e não dá para escolher; o XeSS continua podendo
    setClancyLauncherOption(dir, 'upscaler', 'off')
    expect(readFileSync(ini, 'utf8')).toContain('upscaler = game taa\r\n')
    o = clancyLauncherOptions(dir, cat)
    expect([o.upscaler_mode.value, o.frame_generation.value]).toEqual(['', 'off']) // o FSR 2x não roda sem upscaler
    expect(() => setClancyLauncherOption(dir, 'upscaler_mode', 'quality')).toThrow(ClancyChoiceError)
    expect(() => setClancyLauncherOption(dir, 'frame_generation', 'mvfg 2x')).toThrow(ClancyChoiceError)
    setClancyLauncherOption(dir, 'frame_generation', 'xess 2x')
    expect(clancyLauncherOptions(dir, cat).frame_generation.value).toBe('xess 2x')
    // padrão = o do Clancy Launcher; opção que não vem do launcher.ini: nada
    setClancyLauncherOption(dir, 'upscaler', 'default')
    expect(readFileSync(ini, 'utf8')).toContain('upscaler = fsr native\r\n')
    expect(setClancyLauncherOption(dir, 'bvh_quality', 'high')).toBe(false)
  })

  it('geração de quadros: lista por placa como o Clancy Launcher; perfil leva gerador e fator', () => {
    expect([rtxSeries('NVIDIA GeForce RTX 5070 Ti'), rtxSeries('NVIDIA GeForce RTX 4060 Laptop GPU'), rtxSeries('GTX 1660')]).toEqual([5, 4, null])
    const l = layerAt(port({ dlss: true, xess: true }))
    expect(frameGenerationChoices(l, { nvidia: false, rtx: 0, intelMfg: true })).toEqual(['off', 'fsr 2x', 'mvfg 2x', 'mvfg 3x', 'mvfg 4x', 'xess 2x', 'xess 3x', 'xess 4x'])
    expect(frameGenerationChoices(l, { nvidia: true, rtx: 3, intelMfg: false }).filter((v) => v.includes('x') && /dlss|xess/.test(v))).toEqual(['dlss 2x', 'xess 2x'])
    expect(frameGenerationChoices(layerAt(port()))).toEqual(['off', 'fsr 2x', 'mvfg 2x', 'mvfg 3x', 'mvfg 4x']) // sem as bibliotecas
    expect(splitFrameGeneration({ frame_generation: 'dlss 3x', vsync: 'on' })).toEqual({ frame_generator: 'dlss', frame_generation: '3x', vsync: 'on' })
    expect(splitFrameGeneration({ frame_generation: 'off' })).toEqual({ frame_generation: 'off' })
    expect(joinFrameGeneration({ frame_generator: 'dlss', frame_generation: '3x' })).toEqual({ frame_generation: 'dlss 3x' })
    expect(joinFrameGeneration({ frame_generator: 'dlss', frame_generation: 'off' })).toEqual({ frame_generation: 'off' })
  })

  it('1.7.5: Series S troca native por quality, fps fora dos passos por variável, ultra, V-Sync e texturas', () => {
    expect(upscalerForConsole('fsr native', true)).toBe('fsr quality')
    expect(upscalerForConsole('fsr native', false)).toBe('fsr native')
    expect([frameRate('45'), frameRate('14'), frameRate('x')]).toEqual([45, 60, 60])
    const l = layerAt(port({ fsr: true }))
    const s = ClancySettings.parse('upscaler = fsr native\nframe_rate = 45\nvsync = on\ntexture_upgrades = 20\nrt_omm = off\nupscaler = fsr ultra quality')
    const { file } = menuChoices(s, l, { consoleModel: 'series-x' })
    const v = new Map(file)
    expect([v.get('upscaler_mode'), v.get('frame_rate'), v.get('vsync'), v.get('texture_upgrades_a_frame')]).toEqual(['ultra quality', 'default', 'on', '20'])
    const e = environment(s, l, true, 's')
    expect(get(e, 'CLANCY_FRAME_RATE')).toBe('45')
    expect(get(e, 'CLANCY_RT_OMM')).toBe('0')
    expect(ultraValues(true, '').every(([, x]) => x === 'ultra')).toBe(true)
    expect(ultraValues(false, 'tree_quality = ultra\r\nwater_quality = high\r\n')).toEqual([['tree_quality', 'default']])
    // resolução "monitor": o tamanho do monitor; fora da lista do jogo vai por variável
    const m = ClancySettings.parse('resolution = monitor')
    expect(new Map(menuChoices(m, l, { monitorSize: () => ({ width: 2560, height: 1600 }) }).file).get('resolution')).toBe('default')
    expect(get(environment(m, l, true, 's', { monitorSize: () => ({ width: 2560, height: 1600 }) }), 'CLANCY_RESOLUTION')).toBe('2560x1600')
  })
})
