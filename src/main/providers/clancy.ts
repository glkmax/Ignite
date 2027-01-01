/**
 * O PLAY do Clancy Launcher, para jogar direto pelo nosso launcher com as mesmas configurações.
 *
 * Porte fiel de apps/clancy-launcher/src/{settings,play,paths,system}.rs (ka1qux/clancy-larp, v1.7.5):
 * lê as escolhas do launcher.ini do port, grava settings.ini e menu_style.ini na pasta de dados do jogo
 * (data/<TitleId>/) e monta as variáveis CLANCY_* e a linha de comando do clancy.exe.
 * Sem isso o clancy.exe abre sem CLANCY_DATA_DIR: outra pasta de dados, sem as configurações (nem os saves).
 *
 * Ao atualizar o Clancy, compare com o play.rs e o settings.rs (DEFAULTS) da tag nova: chaves novas do
 * launcher.ini entram aqui.
 *
 * Embaixo, a ponte com a aba Gráficos: as opções do settings.ini que este PLAY grava a cada Jogar vêm do
 * launcher.ini, então a aba as mostra e as troca lá (no formato do Clancy Launcher).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { mergeOwned, ULTIMATE_EDITION_ID, VICE_CITY_PACK_ID } from './addons'

export const GAME_EXE = 'game_scarlett_master.exe'

/** settings.rs PROMPTS_VERSION: launcher.ini de antes da 1.7.4 tem `prompts = xbox` como padrão antigo. */
const PROMPTS_VERSION = '2'

/** Toda chave do launcher.ini com o padrão (settings.rs DEFAULTS, v1.7.5). */
const DEFAULTS: readonly (readonly [string, string])[] = [
  ['ui_language', ''],
  ['game_dir', ''],
  ['console', 'series-x'],
  ['language', 'auto'],
  ['skip_intro', 'off'],
  ['window_mode', 'borderless'],
  ['monitor', 'primary'],
  ['resolution', 'default'],
  ['screen_size', 'on'],
  ['frame_rate', '60'],
  ['vsync', 'off'],
  ['even_pacing', 'off'],
  ['hdr', 'off'],
  ['exposure', '0'],
  ['upscaler', 'fsr native'],
  ['fsr_version', 'newest'],
  ['sharpening', 'default'],
  ['frame_generation', 'off'],
  ['fg_backend', 'ngx'],
  ['texture_detail', 'full'],
  ['stream_budget', 'default'],
  ['texture_upgrades', 'default'],
  ['input', 'auto'],
  ['mouse_sens', '1.0'],
  ['invert_y', 'off'],
  ['prompts', 'auto'],
  ['prompts_version', PROMPTS_VERSION],
  ['ds_triggers', 'off'],
  ['sdl_pads', 'off'],
  ['first_person', 'off'],
  ['perf_panel', 'off'],
  ['audio_lock', 'auto'],
  ['weather_fix', 'off'],
  ['rt_omm', 'on'],
  ['quality_ultra', 'off'],
  ['metrics', 'off'],
  ['pipelines_all', 'off'],
  ['pipeline_wait', 'off'],
  // Store add-ons treated as owned offline (Ultimate Edition, Vice City Pack, extra IDs): CLANCY_OWNED
  ['store_ultimate', 'off'],
  ['store_vice_city', 'off'],
  ['store_owned', ''],
  ['extra', ''],
  ['reco_version', ''],
  ['driver_dismissed', ''],
  ['shaders_seen', ''],
  ['rebar_seen', ''],
  ['save_backup', 'on'],
  ['memory_check', 'on'],
  ['close_on_play', 'on'],
  ['last_tab', 'game'],
  ['nv_heap', 'ask'],
  ['nv_heap_crash', '0'],
  ['update_check', 'on'],
  ['update_tests', 'off'],
  ['saves_import', 'ask'],
  ['crash_seen', '0']
]

/** O padrão de uma chave do launcher.ini ('' = chave desconhecida). */
export function clancyDefault(key: string): string {
  return DEFAULTS.find(([k]) => k === key)?.[1] ?? ''
}

export class ClancySettings {
  private values = new Map<string, string>(DEFAULTS.map(([k, v]) => [k, v]))

  /** Padrões + cada linha "chave = valor" com chave conhecida (minúsculas e _). */
  static parse(text: string): ClancySettings {
    const s = new ClancySettings()
    let promptsVersion: string | null = null
    for (const raw of splitLines(text)) {
      const line = raw.replace(/^﻿+/, '')
      const at = line.indexOf('=')
      if (at < 0) continue
      const key = line.slice(0, at).trim()
      if (!key || !/^[a-z_]+$/.test(key)) continue
      if (key === 'prompts_version') promptsVersion = line.slice(at + 1).trim()
      s.set(key, line.slice(at + 1).trim())
    }
    // escrito antes da 1.7.4: `xbox`, o padrão antigo, vira `auto`
    if (promptsVersion !== PROMPTS_VERSION) {
      if (s.get('prompts') === 'xbox') s.set('prompts', 'auto')
      s.set('prompts_version', PROMPTS_VERSION)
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
export const hasStreamline = (l: ClancyLayer): boolean => existsSync(join(l.bin, 'streamline', 'sl.interposer.dll'))
export const hasSdl = (l: ClancyLayer): boolean => existsSync(join(l.bin, 'sdl', 'SDL3.dll'))

/** Streamline só onde roda: os arquivos aqui e o frame generation do DLSS pedido. */
function streamlineUsable(s: ClancySettings, layer: ClancyLayer | null): boolean {
  return layer !== null && hasStreamline(layer) && s.get('frame_generation').startsWith('dlss ')
}

/** Modo "native" no Series S vira "quality" (+0x2219650: sem memória na partida). */
export function upscalerForConsole(upscaler: string, seriesS: boolean): string {
  return seriesS && upscaler.endsWith(' native') ? `${upscaler.slice(0, -' native'.length)} quality` : upscaler
}

function xessFactor(choice: string): string | null {
  return ({ 'xess 2x': '2', 'xess 3x': '3', 'xess 4x': '4' } as Record<string, string>)[choice] ?? null
}

export type Values = [string, string][]

/** Tamanhos da lista do jogo (system.rs RES_SIZES). */
export const RES_SIZES = ['3840x2160', '2560x1440', '1920x1080', '1664x936', '1600x900', '1280x720', '5120x2160', '3840x1600', '3440x1440', '2560x1080', '5120x1440', '3840x1080']

/** Um tamanho que a camada aceita na saída (system.rs fits_output). */
export function fitsOutput(w: number, h: number): boolean {
  return w >= 1280 && w <= 7680 && h >= 720 && h <= 4320 && w % 2 === 0 && h % 2 === 0
}

/**
 * O tamanho do monitor escolhido no launcher.ini ("primary" ou o nome do Windows, \\.\DISPLAY2).
 * Quem chama sabe medir (Electron); sem isso, a escolha "monitor" fica sem tamanho.
 */
export type MonitorSize = (monitor: string) => { width: number; height: number } | null

/** O tamanho de saída de uma escolha: "monitor" o do monitor (se cabe), "default" nenhum, senão o próprio. */
export function resolutionOf(choice: string, monitor: string, monitorSize: MonitorSize): string | null {
  if (choice === 'default' || choice === '') return null
  if (choice !== 'monitor') return choice
  const m = monitorSize(monitor)
  return m && fitsOutput(m.width, m.height) ? `${m.width}x${m.height}` : null
}

/** CLANCY_RESOLUTION para um tamanho fora da lista do jogo (o do monitor, 2560x1600...). */
function resolutionVariable(choice: string, monitor: string, monitorSize: MonitorSize): string | null {
  const r = resolutionOf(choice, monitor, monitorSize)
  return r && !RES_SIZES.includes(r) ? r : null
}

export const UPSCALER_MODES = ['native', 'ultra quality', 'quality', 'balanced', 'performance', 'ultra performance']

function modeOf(upscaler: string, prefix: string): string | null {
  if (!upscaler.startsWith(prefix)) return null
  const mode = upscaler.slice(prefix.length)
  return UPSCALER_MODES.includes(mode) ? mode : null
}

const FRAME_GENERATION: Record<string, [string, string]> = {
  'dlss 2x': ['dlss', '2x'],
  'dlss 3x': ['dlss', '3x'],
  'dlss 4x': ['dlss', '4x'],
  'fsr 2x': ['fsr', '2x'],
  'mvfg 2x': ['mvfg', '2x'],
  'mvfg 3x': ['mvfg', '3x'],
  'mvfg 4x': ['mvfg', '4x']
}

function frameGeneration(file: Values, choice: string): void {
  const p = FRAME_GENERATION[choice]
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

/** Os limites do fps do menu (F10) e do settings.ini; o launcher aceita qualquer inteiro de 15 a 240. */
export const RATE_STEPS = [30, 40, 60, 120, 240]
const RATE_MIN = 15
const RATE_MAX = 240

/** O limite de fps que o valor pede, de 15 a 240; 60 para qualquer outra coisa. */
export function frameRate(value: string): number {
  const v = value.trim()
  if (!/^\d+$/.test(v)) return 60
  const n = Number(v)
  return n >= RATE_MIN && n <= RATE_MAX ? n : 60
}

export interface PlayContext {
  /** o console do botão (null = o do launcher.ini) */
  consoleModel?: string | null
  monitorSize?: MonitorSize
  /** a placa deste PC, para as escolhas de geração de quadros (sem ela: todas) */
  hardware?: ClancyHardware
}

/** O que o Clancy Launcher olha na placa para a lista de geração de quadros (system.rs). */
export interface ClancyHardware {
  nvidia: boolean
  /** a série da RTX (5 = RTX 50); 0 = não é RTX; null = não se sabe */
  rtx: number | null
  /** placa da Intel (Arc ou só a integrada): a única com o XeSS 3x e 4x */
  intelMfg: boolean
}

/** A série de uma RTX pelo nome ("NVIDIA GeForce RTX 5070 Ti" → 5), como system.rs rtx_series. */
export function rtxSeries(gpu: string): number | null {
  for (const rest of gpu.toUpperCase().split('RTX').slice(1)) {
    const digits = /^\s*(\d+)/.exec(rest)?.[1] ?? ''
    if (digits.length === 4) return Number(digits[0])
  }
  return null
}

const noMonitor: MonitorSize = () => null

/** O que settings.ini (file) e menu_style.ini (menu) da pasta de dados do jogo recebem. */
export function menuChoices(s: ClancySettings, layer: ClancyLayer | null, ctx: PlayContext = {}): { file: Values; menu: Values } {
  const file: Values = []
  const menu: Values = []
  const monitorSize = ctx.monitorSize ?? noMonitor
  file.push(['language', s.get('language') === 'auto' ? 'default' : s.get('language')])
  // tamanho da lista do jogo vai ao arquivo; outro (o do monitor) só por variável, o arquivo no do jogo
  const res = resolutionOf(s.get('resolution'), s.get('monitor'), monitorSize)
  file.push(['resolution', res && RES_SIZES.includes(res) ? res : 'default'])
  // os passos do menu vão ao arquivo (o F10 muda); outro limite vai por variável
  const rate = frameRate(s.get('frame_rate'))
  file.push(['frame_rate', RATE_STEPS.includes(rate) ? String(rate) : 'default'])
  // DLSS escolhido sem a DLL do DLSS aqui: o mesmo modo pelo FSR
  let up = upscalerForConsole(s.get('upscaler'), (ctx.consoleModel ?? s.get('console')) === 'series-s')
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
  file.push(['texture_upgrades_a_frame', s.get('texture_upgrades')])
  file.push(['first_person', s.get('first_person')])
  // V-Sync: o interruptor do próprio menu F10
  file.push(['vsync', s.get('vsync')])
  if (s.get('window_mode') !== 'fullscreen') menu.push(['display_mode', s.get('window_mode')])
  menu.push(['output', s.on('hdr') ? '1' : '0'])
  menu.push(['prompts', s.get('prompts')])
  menu.push(['controls', s.get('input')])
  menu.push(['ds_triggers', s.on('ds_triggers') ? '1' : '0'])
  menu.push(['perf_overlay', s.on('perf_panel') ? '1' : '0'])
  menu.push(['fg_backend', streamlineUsable(s, layer) && s.get('fg_backend') === 'streamline' ? 'streamline' : 'ngx'])
  return { file, menu }
}

/** As opções de qualidade com nível `ultra` (a página [untested]), como a qualidade ultra experimental as põe. */
export const ULTRA_KEYS = [
  'directional_shadow_quality', 'global_illumination_quality', 'lighting_quality', 'local_shadow_quality',
  'mirror_quality', 'particle_quality', 'reflection_quality', 'subsurface_scatter_quality', 'tessellation',
  'volumetrics_quality', 'water_quality', 'alpha_transmission', 'bvh_quality', 'decal_quality',
  'deepsurface_quality', 'fur_display_quality', 'hair_gpu_memory_budget', 'hair_simulation_quality',
  'texture_streaming_quality', 'people_texture_limit', 'people_props_texture_limit', 'pom_quality',
  'rt_directional_shadows', 'rt_local_shadows', 'shadow_alpha_shadow_quality', 'shadow_grass_shadows',
  'shadow_soft_shadows', 'tree_quality', 'imposter_quality', 'vehicle_texture_limit',
  'volumetrics_lighting_quality', 'water_lighting_quality', 'water_simulation_quality',
  'water_surface_wave_sim_quality', 'water_tessellation_quality', 'weapon_texture_limit', 'timecycle_quality'
]

/**
 * A qualidade ultra como linhas do settings.ini: ligada, toda opção de ULTRA_KEYS em `ultra`; desligada,
 * de volta a `default` só as que o arquivo de agora tem em `ultra` (outro nível posto à mão fica).
 */
export function ultraValues(on: boolean, current: string): Values {
  const atUltra = (k: string): boolean => {
    for (const l of [...splitLines(current)].reverse()) {
      const at = l.indexOf('=')
      if (at < 0) continue
      if (l.slice(0, at).trim().toLowerCase() === k.toLowerCase()) return l.slice(at + 1).trim().toLowerCase() === 'ultra'
    }
    return false
  }
  return ULTRA_KEYS.filter((k) => on || atUltra(k)).map((k): [string, string] => [k, on ? 'ultra' : 'default'])
}

/** Cópias dos saves guardadas (as mais novas). */
const SAVE_BACKUPS = 5

/**
 * Os saves do jogo (data\<título>\saves e storage) copiados para backups\saves-<stamp> antes de jogar;
 * as mais antigas além de SAVE_BACKUPS saem. Nada quando ainda não há saves.
 */
export function backupSaves(data: string, backups: string, stamp: string): string | null {
  const parts = ['saves', 'storage'].filter((p) => {
    try {
      return statSync(join(data, p)).isDirectory()
    } catch {
      return false
    }
  })
  if (parts.length === 0) return null
  const to = join(backups, `saves-${stamp}`)
  for (const p of parts) cpSync(join(data, p), join(to, p), { recursive: true })
  const kept = readdirSync(backups, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('saves-'))
    .map((e) => e.name)
    .sort()
  while (kept.length > SAVE_BACKUPS) rmSync(join(backups, kept.shift()!), { recursive: true, force: true })
  return to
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
export function environment(s: ClancySettings, layer: ClancyLayer, filesWritten: boolean, stamp: string, ctx: PlayContext = {}): [string, string][] {
  const e: [string, string][] = []
  const monitorSize = ctx.monitorSize ?? noMonitor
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
  // o frame generation da Intel é uma swap chain própria, pedida por variável (o do jogo fica desligado)
  const factor = xessFactor(s.get('frame_generation'))
  if (factor && hasXess(layer)) {
    set('CLANCY_XESS_FG', factor)
    set('CLANCY_XESS_PATH', join(layer.bin, 'xess'))
  }
  const size = resolutionVariable(s.get('resolution'), s.get('monitor'), monitorSize)
  if (size) set('CLANCY_RESOLUTION', size)
  // o monitor do jogo, quando não é o principal
  if (s.get('monitor') !== 'primary' && s.get('monitor') !== '') set('CLANCY_MONITOR', s.get('monitor'))
  if (hasFsr(layer)) {
    set('CLANCY_FSR_PATH', join(layer.bin, 'fsr'))
    if (s.get('fsr_version') === '3.1') set('CLANCY_FSR_VERSION', '3')
  }
  if (!filesWritten) {
    // sem TitleId para achar os arquivos do jogo: as escolhas vão por variável
    const { file, menu } = menuChoices(s, layer, ctx)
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
    const scales: Record<string, string> = {
      native: '1',
      quality: '0.667',
      balanced: '0.58',
      performance: '0.5',
      'ultra quality': '0.77',
      'ultra performance': '0.333'
    }
    for (const [k, v] of [...file, ...menu]) {
      if (k === 'upscaler_mode') {
        if (scales[v]) set('CLANCY_UPSCALER_SCALE', scales[v])
        continue
      }
      if (v !== 'default' && names[k]) set(names[k], v)
    }
  }
  if (s.get('mouse_sens') !== '1.0') set('CLANCY_MOUSE_SENS', s.get('mouse_sens'))
  if (s.on('invert_y')) set('CLANCY_MOUSE_INVERT_Y', '1')
  if (s.get('audio_lock') === 'on') set('CLANCY_AUDIO_LOCK', '1')
  else if (s.get('audio_lock') === 'off') set('CLANCY_AUDIO_LOCK', '0')
  if (s.on('weather_fix')) set('CLANCY_WEATHER_FIX', '1')
  // micromapas de opacidade: ligados por padrão onde a placa tem; o interruptor desligado pede desligados
  if (!s.on('rt_omm')) set('CLANCY_RT_OMM', '0')
  // um limite entre os passos do menu (45, 50, 75...): a variável aceita qualquer inteiro
  const rate = frameRate(s.get('frame_rate'))
  if (!RATE_STEPS.includes(rate)) set('CLANCY_FRAME_RATE', String(rate))
  if (s.on('sdl_pads') && hasSdl(layer)) set('CLANCY_SDL_PATH', join(layer.bin, 'sdl'))
  if (s.on('even_pacing')) set('CLANCY_EVEN_PACING', '1')
  if (s.on('metrics')) set('CLANCY_METRICS', join(layer.home, 'logs', `metrics-${stamp}.csv`))
  if (s.on('pipelines_all')) set('CLANCY_PIPELINES_ALL', '1')
  if (s.get('pipeline_wait') !== 'off') set('CLANCY_PIPELINE_WAIT_MS', s.get('pipeline_wait'))
  const owned = ownedIds(s)
  if (owned) set('CLANCY_OWNED', owned)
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

/** The Store IDs the Clancy Launcher's Store switches and its extra-IDs field ask for, comma-separated ('' = none). */
function ownedIds(s: ClancySettings): string {
  const ids = s.get('store_owned').split(',')
  if (s.on('store_vice_city')) ids.unshift(VICE_CITY_PACK_ID)
  if (s.on('store_ultimate')) ids.unshift(ULTIMATE_EDITION_ID)
  return mergeOwned('', ids)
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
 * Prepara o PLAY: cria data/cache/logs, guarda os saves (save_backup), grava os arquivos do jogo (quando
 * acha o TitleId) e devolve exe, argumentos, variáveis e logs. Lê o launcher.ini na hora (o beforePlay já
 * gravou o game_dir).
 */
export function prepareClancyStart(portDir: string, consoleModel: string | null, monitorSize: MonitorSize = noMonitor): ClancyStart {
  const layer = layerAt(portDir)
  const s = ClancySettings.load(join(portDir, 'launcher.ini'))
  const ctx: PlayContext = { consoleModel, monitorSize }
  for (const d of ['data', 'cache', 'logs']) mkdirSync(join(layer.home, d), { recursive: true })
  const id = titleId(s.get('game_dir'))
  if (id) {
    const { file, menu } = menuChoices(s, layer, ctx)
    const data = join(layer.home, 'data', id)
    // os saves como estão antes desta partida (um save cortado, um script que deu errado)
    if (s.on('save_backup')) {
      try {
        mkdirSync(join(layer.home, 'backups'), { recursive: true })
        backupSaves(data, join(layer.home, 'backups'), stampNow())
      } catch {
        // como no Clancy: sem cópia, joga do mesmo jeito
      }
    }
    const ini = join(data, 'settings.ini')
    let current = ''
    try {
      current = readFileSync(ini, 'utf8')
    } catch {
      // arquivo novo
    }
    setIniValues(ini, [...file, ...ultraValues(s.on('quality_ultra'), current)])
    setIniValues(join(data, 'menu_style.ini'), menu)
  }
  return {
    exe: layer.exe,
    args: clancyArguments(s, consoleModel),
    cwd: layer.home,
    env: Object.fromEntries(environment(s, layer, id !== null, stampNow(), ctx)),
    logs: { out: join(layer.home, 'logs', 'play-out.log'), err: join(layer.home, 'logs', 'play.log') }
  }
}

/* ---------------------------------------------------------------------------------------------------
 * Ponte com a aba Gráficos: as opções do settings.ini que o PLAY acima grava a cada Jogar.
 * Mostram o valor com que o jogo abre e trocam a escolha do launcher.ini (a do Clancy Launcher), que o
 * Series X / Series S daqui e o próprio Clancy Launcher leem.
 * ------------------------------------------------------------------------------------------------- */

/** Uma opção do settings.ini que vem do launcher.ini. */
export interface ClancyLauncherOption {
  /** o valor com que o jogo abre ('' = sem uso agora: o modo do upscaler com o upscaler desligado) */
  value: string
  /** valores que dá para escolher aqui (o "default" à parte) */
  values: string[]
}

const FG_FACTORS: Record<string, string[]> = { fsr: ['2x'], mvfg: ['2x', '3x', '4x'], dlss: ['2x', '3x', '4x'], xess: ['2x', '3x', '4x'] }

/**
 * A lista de geração de quadros do Clancy Launcher (ui.rs): FSR 2x, MVFG até 4x, DLSS na NVIDIA (3x e 4x
 * só na RTX 50) e Intel XeSS onde o port tem a biblioteca (3x e 4x só em placa da Intel).
 */
export function frameGenerationChoices(layer: ClancyLayer, hw?: ClancyHardware): string[] {
  const v = ['off', 'fsr 2x', 'mvfg 2x', 'mvfg 3x', 'mvfg 4x']
  const all = ['2x', '3x', '4x']
  if (hw ? hw.nvidia : hasDlss(layer)) {
    for (const f of hw?.rtx == null || hw.rtx >= 5 ? all : ['2x']) v.push(`dlss ${f}`)
  }
  if (hasXess(layer)) for (const f of !hw || hw.intelMfg ? all : ['2x']) v.push(`xess ${f}`)
  return v
}

/**
 * A geração de quadros é uma escolha só no launcher.ini ("dlss 3x") e duas no settings.ini (gerador e
 * fator). O perfil guarda as duas, para passar de um port a outro; o Clancy junta ao receber.
 */
export function splitFrameGeneration(values: Record<string, string>): Record<string, string> {
  const m = /^(dlss|fsr|mvfg|xess) ([234]x)$/.exec(values.frame_generation ?? '')
  return m ? { ...values, frame_generator: m[1], frame_generation: m[2] } : values
}

export function joinFrameGeneration(values: Record<string, string>): Record<string, string> {
  const { frame_generator: gen, ...rest } = values
  const f = rest.frame_generation
  if (gen && /^[234]x$/.test(f ?? '')) rest.frame_generation = `${gen} ${f}`
  return rest
}

/** No Clancy, o gerador vai junto na geração de quadros: a aba não mostra à parte. */
export const CLANCY_FOLDED_KEYS = ['frame_generator']

/** O upscaler e o modo escolhidos no launcher.ini ("dlss quality" → dlss, quality; "game taa" → off). */
function upscalerChoice(s: ClancySettings): { by: string; mode: string } {
  const up = s.get('upscaler')
  for (const by of ['dlss', 'fsr']) {
    const mode = modeOf(up, `${by} `)
    if (mode) return { by, mode }
  }
  return { by: 'off', mode: '' }
}

/** O gerador e o fator escolhidos ("xess 2x" → xess, 2x; "off" → '', ''). */
function frameGenChoice(s: ClancySettings): { gen: string; factor: string } {
  const m = /^(dlss|fsr|mvfg|xess) ([234]x)$/.exec(s.get('frame_generation'))
  return m ? { gen: m[1], factor: m[2] } : { gen: '', factor: '' }
}

/**
 * As opções do launcher.ini como a aba as mostra: chave do settings.ini → valor com que o jogo abre e o que
 * dá para escolher. `catalog` = valores que o jogo aceita (o catálogo do Clancy), para as que passam direto.
 */
export function clancyLauncherOptions(portDir: string, catalog: Record<string, string[]>, ctx: PlayContext = {}): Record<string, ClancyLauncherOption> {
  const layer = layerAt(portDir)
  const s = ClancySettings.load(join(portDir, 'launcher.ini'))
  const written = new Map(menuChoices(s, layer, ctx).file)
  const out: Record<string, ClancyLauncherOption> = {}
  const put = (key: string, values: string[], value = written.get(key) ?? ''): void => {
    out[key] = { value, values }
  }
  const monitorSize = ctx.monitorSize ?? noMonitor
  put('language', catalog.language ?? [])
  put('resolution', RES_SIZES, resolutionOf(s.get('resolution'), s.get('monitor'), monitorSize) ?? 'default')
  put('frame_rate', RATE_STEPS.map(String), String(frameRate(s.get('frame_rate'))))
  const ups = ['off', ...(hasDlss(layer) ? ['dlss'] : []), ...(hasFsr(layer) ? ['fsr'] : [])]
  put('upscaler', ups)
  put('upscaler_mode', UPSCALER_MODES)
  put('upscaler_sharpening', catalog.upscaler_sharpening ?? [])
  // a escolha do launcher.ini como o jogo vai usar: o XeSS por variável; os outros só com o upscaler ligado
  const fgChoices = frameGenerationChoices(layer, ctx.hardware)
  const xess = xessFactor(s.get('frame_generation'))
  const gen = written.get('frame_generator')
  const fg = xess && hasXess(layer) ? `xess ${xess}x` : gen ? `${gen} ${written.get('frame_generation')}` : 'off'
  // uma escolha que esta placa não faz (o DLSS 3x fora da RTX 50) continua na lista: é a que está gravada
  put('frame_generation', fgChoices.includes(fg) ? fgChoices : [...fgChoices, fg], fg)
  put('exposure', catalog.exposure ?? [])
  put('texture_detail', catalog.texture_detail ?? [])
  put('texture_upgrades_a_frame', catalog.texture_upgrades_a_frame ?? [])
  put('first_person', ['off', 'on'])
  put('vsync', ['off', 'on'])
  // qualidade ultra ligada: o PLAY põe cada uma em ultra a cada Jogar; troca-se desligando a qualidade ultra
  if (s.on('quality_ultra')) for (const k of ULTRA_KEYS) out[k] = { value: 'ultra', values: [] }
  return out
}

/** Por que uma troca não dá: a opção depende de outra que está desligada. */
export class ClancyChoiceError extends Error {
  constructor(readonly reason: 'upscalerOff' | 'frameGenerationOff' | 'qualityUltra' | 'value') {
    super(reason)
  }
}

/**
 * A troca de uma opção do settings.ini como escolha do launcher.ini: o par chave = valor do Clancy Launcher
 * (null = a opção não vem do launcher.ini). "default" volta ao padrão do Clancy Launcher.
 */
export function clancyLauncherChange(s: ClancySettings, layer: ClancyLayer, key: string, value: string): [string, string] | null {
  const v = value.trim()
  const isDefault = v.toLowerCase() === 'default'
  const { by, mode } = upscalerChoice(s)
  const { gen, factor } = frameGenChoice(s)
  switch (key) {
    case 'language':
      return ['language', isDefault ? 'auto' : v]
    case 'resolution':
      return ['resolution', isDefault ? 'default' : v]
    case 'frame_rate':
      return ['frame_rate', isDefault ? clancyDefault('frame_rate') : String(frameRate(v))]
    case 'upscaler': {
      if (isDefault) return ['upscaler', clancyDefault('upscaler')]
      if (v === 'off') return ['upscaler', 'game taa']
      return ['upscaler', `${v} ${mode || 'quality'}`]
    }
    case 'upscaler_mode':
      if (by === 'off') throw new ClancyChoiceError('upscalerOff')
      return ['upscaler', `${by} ${isDefault ? 'quality' : v}`]
    case 'upscaler_sharpening':
      if (by === 'off') throw new ClancyChoiceError('upscalerOff')
      return ['sharpening', isDefault ? 'default' : v]
    case 'frame_generator': {
      if (isDefault) return ['frame_generation', clancyDefault('frame_generation')]
      if (!gen) throw new ClancyChoiceError('frameGenerationOff')
      if (v !== 'xess' && by === 'off') throw new ClancyChoiceError('upscalerOff')
      const f = (FG_FACTORS[v] ?? []).includes(factor) ? factor : '2x'
      return ['frame_generation', `${v} ${f}`]
    }
    case 'frame_generation': {
      if (isDefault || v === 'off') return ['frame_generation', 'off']
      // "dlss 3x" (a lista da aba) ou só o fator (perfil de outro port): aí, o gerador de agora, ou o da Intel
      // onde existe, senão o do FSR (como as recomendações do Clancy)
      const both = /^(\w+) ([234]x)$/.exec(v)
      const g = both ? both[1] : gen || (hasXess(layer) ? 'xess' : 'fsr')
      const f = both ? both[2] : v
      if (!(FG_FACTORS[g] ?? []).includes(f)) throw new ClancyChoiceError('value')
      if (g === 'xess' && !hasXess(layer)) throw new ClancyChoiceError('value')
      // só o da Intel vai por variável; os outros precisam do upscaler ligado
      if (g !== 'xess' && by === 'off') throw new ClancyChoiceError('upscalerOff')
      return ['frame_generation', `${g} ${f}`]
    }
    case 'exposure': {
      if (isDefault) return ['exposure', '0']
      const n = Number(v)
      if (!Number.isFinite(n)) throw new ClancyChoiceError('value')
      return ['exposure', n === 0 ? '0' : String(n)]
    }
    case 'texture_detail':
      return ['texture_detail', isDefault ? clancyDefault('texture_detail') : v]
    case 'texture_upgrades_a_frame':
      return ['texture_upgrades', isDefault ? 'default' : v]
    case 'first_person':
      return ['first_person', isDefault ? 'off' : v]
    case 'vsync':
      return ['vsync', isDefault ? 'off' : v]
    default:
      if (ULTRA_KEYS.includes(key) && s.on('quality_ultra')) throw new ClancyChoiceError('qualityUltra')
      return null
  }
}

/** Grava a troca no launcher.ini do port (só a linha da chave; o resto fica). */
export function setClancyLauncherOption(portDir: string, key: string, value: string): boolean {
  const file = join(portDir, 'launcher.ini')
  const change = clancyLauncherChange(ClancySettings.load(file), layerAt(portDir), key, value)
  if (!change) return false
  setIniValues(file, [change])
  return true
}
