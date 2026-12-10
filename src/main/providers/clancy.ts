/**
 * O PLAY do Clancy Launcher, para jogar direto pelo nosso launcher com as mesmas configurações.
 *
 * Porte fiel de apps/clancy-launcher/src/{settings,play,paths}.rs (ka1qux/clancy-larp): lê as escolhas
 * do launcher.ini do port, grava settings.ini e menu_style.ini na pasta de dados do jogo
 * (data/<TitleId>/) e monta as variáveis CLANCY_* e a linha de comando do clancy.exe.
 * Sem isso o clancy.exe abre sem CLANCY_DATA_DIR: outra pasta de dados, sem as configurações (nem os saves).
 *
 * Ao atualizar o Clancy, compare com o play.rs de lá: chaves novas do launcher.ini entram aqui.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const GAME_EXE = 'game_scarlett_master.exe'

/** Toda chave do launcher.ini com o padrão (settings.rs DEFAULTS). */
const DEFAULTS: readonly (readonly [string, string])[] = [
  ['ui_language', ''],
  ['game_dir', ''],
  ['console', 'series-x'],
  ['language', 'auto'],
  ['skip_intro', 'off'],
  ['window_mode', 'borderless'],
  ['resolution', 'default'],
  ['screen_size', 'on'],
  ['frame_rate', '60'],
  ['hdr', 'off'],
  ['exposure', '0'],
  ['upscaler', 'fsr native'],
  ['fsr_version', 'newest'],
  ['sharpening', 'default'],
  ['frame_generation', 'off'],
  ['texture_detail', 'full'],
  ['stream_budget', 'default'],
  ['input', 'auto'],
  ['darner_mouse', 'on'],
  ['mouse_sens', '1.0'],
  ['invert_y', 'off'],
  ['prompts', 'xbox'],
  ['ds_triggers', 'off'],
  ['first_person', 'off'],
  ['perf_panel', 'off'],
  ['audio_lock', 'auto'],
  ['weather_fix', 'off'],
  ['metrics', 'off'],
  ['pipelines_all', 'off'],
  ['pipeline_wait', 'off'],
  ['extra', ''],
  ['close_on_play', 'on'],
  ['last_tab', 'game'],
  ['nv_heap', 'ask'],
  ['nv_heap_crash', '0'],
  ['update_check', 'on'],
  ['saves_import', 'ask'],
  ['crash_seen', '0']
]

export class ClancySettings {
  private values = new Map<string, string>(DEFAULTS.map(([k, v]) => [k, v]))

  /** Padrões + cada linha "chave = valor" com chave conhecida (minúsculas e _). */
  static parse(text: string): ClancySettings {
    const s = new ClancySettings()
    for (const raw of splitLines(text)) {
      const line = raw.replace(/^﻿+/, '')
      const at = line.indexOf('=')
      if (at < 0) continue
      const key = line.slice(0, at).trim()
      if (!key || !/^[a-z_]+$/.test(key)) continue
      s.set(key, line.slice(at + 1).trim())
    }
    return s
  }

  static load(file: string): ClancySettings {
    try {
      return ClancySettings.parse(readFileSync(file, 'utf8'))
    } catch {
      return new ClancySettings()
    }
  }

  get(key: string): string {
    return this.values.get(key) ?? ''
  }

  /** Só chaves conhecidas (como no Clancy). */
  set(key: string, value: string): void {
    if (this.values.has(key)) this.values.set(key, value)
  }

  on(key: string): boolean {
    return this.get(key) === 'on'
  }
}

/** Como str::lines() do Rust: separa em \n, tira o \r do fim, sem linha vazia final. */
function splitLines(text: string): string[] {
  if (!text) return []
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l))
  if (text.endsWith('\n')) lines.pop()
  return lines
}

/** Onde o Clancy está: a pasta do port (home) e a bin com clancy.exe e as DLLs. */
export interface ClancyLayer {
  home: string
  bin: string
  exe: string
}

export function layerAt(portDir: string): ClancyLayer {
  const bin = join(portDir, 'bin')
  return { home: portDir, bin, exe: join(bin, 'clancy.exe') }
}

export const hasFsr = (l: ClancyLayer): boolean => existsSync(join(l.bin, 'fsr', 'amd_fidelityfx_loader_dx12.dll'))
export const hasDlss = (l: ClancyLayer): boolean => existsSync(join(l.bin, 'dlss', 'nvngx_dlss.dll'))
export const hasXess = (l: ClancyLayer): boolean => existsSync(join(l.bin, 'xess', 'libxess_fg.dll')) && existsSync(join(l.bin, 'xess', 'libxell.dll'))

function xessFactor(choice: string): string | null {
  return ({ 'xess 2x': '2', 'xess 3x': '3', 'xess 4x': '4' } as Record<string, string>)[choice] ?? null
}

export type Values = [string, string][]

function modeOf(upscaler: string, prefix: string): string | null {
  if (!upscaler.startsWith(prefix)) return null
  const mode = upscaler.slice(prefix.length)
  return ['native', 'quality', 'balanced', 'performance'].includes(mode) ? mode : null
}

function frameGeneration(file: Values, choice: string): void {
  const pairs: Record<string, [string, string]> = {
    'dlss 2x': ['dlss', '2x'],
    'fsr 2x': ['fsr', '2x'],
    'mvfg 2x': ['mvfg', '2x'],
    'mvfg 3x': ['mvfg', '3x'],
    'mvfg 4x': ['mvfg', '4x']
  }
  const p = pairs[choice]
  if (!p) {
    file.push(['frame_generation', 'off'])
    return
  }
  file.push(['frame_generator', p[0]])
  file.push(['frame_generation', p[1]])
}

/** Passo mais próximo do menu (o primeiro de dois tão próximos); 0 = "default"; sinal sempre. */
export function exposure(value: string): string {
  const STEPS = [-2.0, -1.5, -1.0, -0.75, -0.5, -0.25, 0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0]
  const parsed = Number(value.trim())
  const v = value.trim() !== '' && Number.isFinite(parsed) ? parsed : 0
  let near = STEPS[0]
  for (const s of STEPS) if (Math.abs(s - v) < Math.abs(near - v)) near = s
  if (near === 0) return 'default'
  const two = Math.abs(near).toFixed(2)
  const shown = two.endsWith('0') ? Math.abs(near).toFixed(1) : two
  return `${near < 0 ? '-' : '+'}${shown}`
}

/** O que settings.ini (file) e menu_style.ini (menu) da pasta de dados do jogo recebem. */
export function menuChoices(s: ClancySettings, layer: ClancyLayer | null): { file: Values; menu: Values } {
  const file: Values = []
  const menu: Values = []
  file.push(['language', s.get('language') === 'auto' ? 'default' : s.get('language')])
  file.push(['resolution', s.get('resolution')])
  file.push(['frame_rate', s.get('frame_rate')])
  // DLSS escolhido sem a DLL do DLSS aqui: o mesmo modo pelo FSR
  let up = s.get('upscaler')
  const dlssMode = modeOf(up, 'dlss ')
  if (dlssMode && !(layer && hasDlss(layer))) up = `fsr ${dlssMode}`
  const dlss = modeOf(up, 'dlss ')
  const fsr = modeOf(up, 'fsr ')
  if (dlss) {
    file.push(['upscaler', 'dlss'], ['upscaler_mode', dlss], ['upscaler_sharpening', s.get('sharpening')])
    frameGeneration(file, s.get('frame_generation'))
  } else if (fsr && layer && hasFsr(layer)) {
    file.push(['upscaler', 'fsr'], ['upscaler_mode', fsr], ['upscaler_sharpening', s.get('sharpening')])
    frameGeneration(file, s.get('frame_generation'))
  } else {
    file.push(['upscaler', 'off'], ['frame_generation', 'off'])
  }
  file.push(['exposure', exposure(s.get('exposure'))])
  file.push(['texture_detail', s.get('texture_detail')])
  file.push(['first_person', s.get('first_person')])
  // o menu F10 guarda a própria chave no mesmo arquivo e vale mais que CLANCY_MNK
  file.push(['darner_mouse', s.get('darner_mouse')])
  if (s.get('window_mode') !== 'fullscreen') menu.push(['display_mode', s.get('window_mode')])
  menu.push(['output', s.on('hdr') ? '1' : '0'])
  menu.push(['prompts', s.get('prompts')])
  menu.push(['controls', s.get('input')])
  menu.push(['ds_triggers', s.on('ds_triggers') ? '1' : '0'])
  menu.push(['perf_overlay', s.on('perf_panel') ? '1' : '0'])
  return { file, menu }
}

/** Grava `values` no .ini: substitui a última linha da chave (sem diferenciar maiúsculas) ou acrescenta. CRLF, sem BOM. */
export function setIniValues(path: string, values: Values): void {
  let lines: string[] = []
  try {
    lines = splitLines(readFileSync(path, 'utf8'))
  } catch {
    // arquivo novo
  }
  for (const [k, v] of values) {
    const line = `${k} = ${v}`
    let at = -1
    for (let i = lines.length - 1; i >= 0; i--) {
      const t = lines[i].trimStart()
      if (t.length >= k.length && t.slice(0, k.length).toLowerCase() === k.toLowerCase() && t.slice(k.length).trimStart().startsWith('=')) {
        at = i
        break
      }
    }
    if (at >= 0) lines[at] = line
    else lines.push(line)
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${lines.join('\r\n')}\r\n`)
}

/** As variáveis com que o clancy.exe começa (nome repetido: vale o último, sem diferenciar maiúsculas). */
export function environment(s: ClancySettings, layer: ClancyLayer, filesWritten: boolean, stamp: string): [string, string][] {
  const e: [string, string][] = []
  const set = (k: string, v: string): void => {
    for (let i = e.length - 1; i >= 0; i--) if (e[i][0].toLowerCase() === k.toLowerCase()) e.splice(i, 1)
    e.push([k, v])
  }
  set('CLANCY_GAME_DIR', s.get('game_dir').trim())
  set('CLANCY_DATA_DIR', join(layer.home, 'data'))
  set('CLANCY_CACHE_DIR', join(layer.home, 'cache'))
  if (s.on('skip_intro')) set('CLANCY_SKIP_INTRO', '1')
  if (s.get('window_mode') === 'fullscreen') set('CLANCY_DISPLAY_MODE', 'fullscreen')
  if (s.on('screen_size')) set('CLANCY_DISPLAY_SIZE', 'host')
  if (hasDlss(layer)) set('CLANCY_DLSS_PATH', join(layer.bin, 'dlss'))
  // o frame generation da Intel é uma swap chain própria, pedida por variável
  const factor = xessFactor(s.get('frame_generation'))
  if (factor && hasXess(layer)) {
    set('CLANCY_XESS_FG', factor)
    set('CLANCY_XESS_PATH', join(layer.bin, 'xess'))
  }
  if (hasFsr(layer)) {
    set('CLANCY_FSR_PATH', join(layer.bin, 'fsr'))
    if (s.get('fsr_version') === '3.1') set('CLANCY_FSR_VERSION', '3')
  }
  if (!filesWritten) {
    // sem TitleId para achar os arquivos do jogo: as escolhas vão por variável
    const { file, menu } = menuChoices(s, layer)
    const names: Record<string, string> = {
      language: 'CLANCY_LANGUAGE',
      resolution: 'CLANCY_RESOLUTION',
      upscaler: 'CLANCY_UPSCALER',
      frame_rate: 'CLANCY_FRAME_RATE',
      output: 'CLANCY_HDR',
      upscaler_sharpening: 'CLANCY_SHARPENING',
      exposure: 'CLANCY_EXPOSURE',
      frame_generation: 'CLANCY_FRAME_GENERATION',
      frame_generator: 'CLANCY_FRAME_GENERATOR',
      texture_detail: 'CLANCY_TEXTURE_DETAIL',
      first_person: 'CLANCY_FIRST_PERSON',
      display_mode: 'CLANCY_DISPLAY_MODE',
      prompts: 'CLANCY_PROMPTS',
      controls: 'CLANCY_CONTROLS',
      ds_triggers: 'CLANCY_DS_TRIGGERS',
      perf_overlay: 'CLANCY_PERF_OVERLAY'
    }
    const scales: Record<string, string> = { native: '1', quality: '0.667', balanced: '0.58', performance: '0.5' }
    for (const [k, v] of [...file, ...menu]) {
      if (k === 'upscaler_mode') {
        if (scales[v]) set('CLANCY_UPSCALER_SCALE', scales[v])
        continue
      }
      if (v !== 'default' && names[k]) set(names[k], v)
    }
  }
  set('CLANCY_MNK', s.on('darner_mouse') ? '1' : '0')
  if (s.get('mouse_sens') !== '1.0') set('CLANCY_MOUSE_SENS', s.get('mouse_sens'))
  if (s.on('invert_y')) set('CLANCY_MOUSE_INVERT_Y', '1')
  if (s.get('audio_lock') === 'on') set('CLANCY_AUDIO_LOCK', '1')
  else if (s.get('audio_lock') === 'off') set('CLANCY_AUDIO_LOCK', '0')
  if (s.on('weather_fix')) set('CLANCY_WEATHER_FIX', '1')
  if (s.on('metrics')) set('CLANCY_METRICS', join(layer.home, 'logs', `metrics-${stamp}.csv`))
  if (s.on('pipelines_all')) set('CLANCY_PIPELINES_ALL', '1')
  if (s.get('pipeline_wait') !== 'off') set('CLANCY_PIPELINE_WAIT_MS', s.get('pipeline_wait'))
  for (const piece of s.get('extra').split(';')) {
    const at = piece.indexOf('=')
    if (at < 0) continue
    const name = piece.slice(0, at).trim()
    if (name.length > 7 && name.slice(0, 7).toUpperCase() === 'CLANCY_' && /^[A-Za-z0-9_]+$/.test(name.slice(7))) {
      set(name.toUpperCase(), piece.slice(at + 1).trim())
    }
  }
  return e
}

/** Orçamento de streaming: 2000 a 16000 MB; qualquer outra coisa deixa o automático. */
export function streamBudget(value: string): number | null {
  const v = value.trim()
  if (!/^\+?\d+$/.test(v)) return null
  const mb = Number(v)
  return mb >= 2000 && mb <= 16000 ? mb : null
}

/** Linha de comando depois do clancy.exe; `consoleModel` = o do botão (null = o do launcher.ini). */
export function clancyArguments(s: ClancySettings, consoleModel: string | null): string[] {
  const a = ['run', join(s.get('game_dir').trim(), GAME_EXE), '--execute', '--console', consoleModel ?? s.get('console')]
  const mb = streamBudget(s.get('stream_budget'))
  if (mb !== null) a.push('--stream-budget', String(mb))
  return a
}

/** TitleId do MicrosoftGame.config na pasta do jogo (8 dígitos hexadecimais), em maiúsculas. */
export function titleId(gameDir: string): string | null {
  let text: string
  try {
    text = readFileSync(join(gameDir.trim(), 'MicrosoftGame.config'), 'utf8')
  } catch {
    return null
  }
  const at = text.indexOf('<TitleId>')
  if (at < 0) return null
  const start = at + '<TitleId>'.length
  const end = text.indexOf('</TitleId>', start)
  if (end < 0) return null
  const id = text.slice(start, end).trim()
  return /^[0-9a-fA-F]{8}$/.test(id) ? id.toUpperCase() : null
}

function stampNow(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export interface ClancyStart {
  exe: string
  args: string[]
  cwd: string
  env: Record<string, string>
  /** saída do clancy.exe, como o Clancy Launcher grava */
  logs: { out: string; err: string }
}

/**
 * Prepara o PLAY: cria data/cache/logs, grava os arquivos do jogo (quando acha o TitleId) e devolve
 * exe, argumentos, variáveis e logs. Lê o launcher.ini na hora (o beforePlay já gravou o game_dir).
 */
export function prepareClancyStart(portDir: string, consoleModel: string | null): ClancyStart {
  const layer = layerAt(portDir)
  const s = ClancySettings.load(join(portDir, 'launcher.ini'))
  for (const d of ['data', 'cache', 'logs']) mkdirSync(join(layer.home, d), { recursive: true })
  const id = titleId(s.get('game_dir'))
  if (id) {
    const { file, menu } = menuChoices(s, layer)
    const data = join(layer.home, 'data', id)
    setIniValues(join(data, 'settings.ini'), file)
    setIniValues(join(data, 'menu_style.ini'), menu)
  }
  return {
    exe: layer.exe,
    args: clancyArguments(s, consoleModel),
    cwd: layer.home,
    env: Object.fromEntries(environment(s, layer, id !== null, stampNow())),
    logs: { out: join(layer.home, 'logs', 'play-out.log'), err: join(layer.home, 'logs', 'play.log') }
  }
}
