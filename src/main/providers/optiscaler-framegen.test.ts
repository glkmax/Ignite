/**
 * OptiScaler e o frame generation do port: ao instalar, o do port é desligado (Clancy: launcher.ini; VODKA:
 * settings.ini, seção [picture]); com o OptiScaler no port, o perfil global de gráficos não o religa.
 * ProviderManager de verdade com o providers.json do projeto, Electron simulado e pastas temporárias.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const paths = { root: '', userData: '' }
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: (name: string) => (name === 'home' ? paths.root : paths.userData),
    getAppPath: () => process.cwd()
  },
  net: { fetch: () => Promise.reject(new Error('offline in tests')) },
  screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ size: { width: 1920, height: 1080 }, scaleFactor: 1 }) }
}))

const { ProviderManager } = await import('./provider-manager')

type Internals = {
  config(id: string): unknown
  portFrameGenOff(c: unknown): Promise<void>
  logFile(id: string): string
}

const env = { ports: process.env.LAUNCHER_PORTS_DIR, appdata: process.env.APPDATA }
let ports: string
let vodkaSettings: string

const installed = (name: string) => ({ tag: 'v1.0.0', name, publishedAt: '2026-01-01T00:00:00Z', prerelease: false })

/** OptiScaler posto pelo launcher: o dxgi.dll na pasta do executável e o manifesto. */
function withOpti(id: string, exeDir: string): void {
  mkdirSync(exeDir, { recursive: true })
  writeFileSync(join(exeDir, 'dxgi.dll'), 'MZ')
  mkdirSync(join(paths.userData, 'ports-arquivos'), { recursive: true })
  writeFileSync(join(paths.userData, 'ports-arquivos', `${id}.optiscaler.json`), JSON.stringify({ tag: 'v0.9.5', publishedAt: '2026-11-16T00:00:00Z', files: ['dxgi.dll'] }))
}

async function makeManager(): Promise<InstanceType<typeof ProviderManager>> {
  const pm = new ProviderManager({ gameDir: () => join(paths.root, 'game'), gameExe: () => join(paths.root, 'game', 'game.exe'), gameReady: () => true, onChange: () => undefined })
  // lê o providers.json do projeto (o init() também liga watcher e consulta releases)
  await pm.reloadConfig()
  return pm
}

beforeEach(() => {
  paths.root = mkdtempSync(join(tmpdir(), 'opti-fg-'))
  paths.userData = join(paths.root, 'userData')
  ports = join(paths.root, 'ports')
  process.env.LAUNCHER_PORTS_DIR = ports
  process.env.APPDATA = join(paths.root, 'appdata')
  mkdirSync(paths.userData, { recursive: true })
  writeFileSync(
    join(paths.userData, 'providers-state.json'),
    JSON.stringify({ portsDir: null, showPrerelease: false, selected: null, installed: { clancy: installed('Clancy'), vodka: installed('VODKA') }, graphicsAuto: false })
  )
  mkdirSync(join(ports, 'clancy', 'bin'), { recursive: true })
  writeFileSync(join(ports, 'clancy', 'launcher.ini'), '; Clancy launcher settings\r\nupscaler = dlss quality\r\nframe_generation = dlss 2x\r\nfg_backend = ngx\r\n')
  mkdirSync(join(ports, 'vodka'), { recursive: true })
  vodkaSettings = join(paths.root, 'appdata', 'app.skuza.vodka', 'data', '7952987A', 'settings.ini')
  mkdirSync(join(vodkaSettings, '..'), { recursive: true })
  writeFileSync(vodkaSettings, '[picture]\nframe_generation = 2x\nframe_generator = xess\nupscaler = dlss\nframe_rate = 60\n\n[untested]\ndesired_fps = 60\n')
})

afterEach(() => {
  if (env.ports === undefined) delete process.env.LAUNCHER_PORTS_DIR
  else process.env.LAUNCHER_PORTS_DIR = env.ports
  if (env.appdata === undefined) delete process.env.APPDATA
  else process.env.APPDATA = env.appdata
  rmSync(paths.root, { recursive: true, force: true })
})

describe('OptiScaler desliga o frame generation do port', () => {
  it('Clancy: frame_generation = off no launcher.ini, o resto do arquivo igual', async () => {
    const pm = (await makeManager()) as unknown as Internals
    await pm.portFrameGenOff(pm.config('clancy'))
    const ini = readFileSync(join(ports, 'clancy', 'launcher.ini'), 'utf8')
    expect(ini).toMatch(/^frame_generation = off\r$/m)
    expect(ini).toContain('upscaler = dlss quality')
    expect(ini).toContain('fg_backend = ngx')
    expect(readFileSync(pm.logFile('clancy'), 'utf8')).toMatch(/OptiScaler: port frame generation: launcher\.ini frame_generation = off/)
  })

  it('VODKA: frame_generation = off dentro de [picture] do settings.ini', async () => {
    const pm = (await makeManager()) as unknown as Internals
    await pm.portFrameGenOff(pm.config('vodka'))
    const ini = readFileSync(vodkaSettings, 'utf8')
    expect(ini).toMatch(/\[picture\]\nframe_generation = off\nframe_generator = xess\nupscaler = dlss/)
    expect(ini).toContain('[untested]\ndesired_fps = 60')
    expect(readFileSync(pm.logFile('vodka'), 'utf8')).toMatch(/frame_generation = off \(was 2x\)/)
  })

  it('VODKA sem settings.ini (port nunca aberto): não falha, só registra', async () => {
    rmSync(vodkaSettings)
    const pm = (await makeManager()) as unknown as Internals
    await pm.portFrameGenOff(pm.config('vodka'))
    expect(existsSync(vodkaSettings)).toBe(false)
    expect(readFileSync(pm.logFile('vodka'), 'utf8')).toMatch(/no frame_generation option to turn off/)
  })
})

describe('perfil global de gráficos com o OptiScaler no port', () => {
  const profile = { fromId: 'clancy', fromName: 'Clancy', savedAt: 1, values: { frame_generation: '3x', frame_generator: 'dlss', frame_rate: '30' }, labels: {} }

  it('não religa o frame generation; as outras opções entram', async () => {
    writeFileSync(vodkaSettings, '[picture]\nframe_generation = off\nframe_generator = xess\nupscaler = dlss\nframe_rate = 60\n')
    writeFileSync(join(paths.userData, 'graphics-profile.json'), JSON.stringify(profile))
    withOpti('vodka', join(ports, 'vodka'))
    const r = await (await makeManager()).applyGraphicsProfile('vodka')
    const ini = readFileSync(vodkaSettings, 'utf8')
    expect(ini).toContain('frame_generation = off')
    expect(ini).toContain('frame_generator = xess')
    expect(ini).toContain('frame_rate = 30')
    expect(r.skipped.filter((s) => s.reason === 'optiscaler').map((s) => s.key).sort()).toEqual(['frame_generation', 'frame_generator'])
  })

  it('sem o OptiScaler, o perfil aplica o frame generation normalmente', async () => {
    writeFileSync(vodkaSettings, '[picture]\nframe_generation = off\nframe_generator = xess\nupscaler = dlss\nframe_rate = 60\n')
    writeFileSync(join(paths.userData, 'graphics-profile.json'), JSON.stringify(profile))
    const r = await (await makeManager()).applyGraphicsProfile('vodka')
    const ini = readFileSync(vodkaSettings, 'utf8')
    expect(ini).toContain('frame_generation = 3x')
    expect(ini).toContain('frame_generator = dlss')
    expect(r.skipped.some((s) => s.reason === 'optiscaler')).toBe(false)
  })
})
