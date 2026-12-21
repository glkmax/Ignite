/** Choosing a ports folder that already holds ports (launcher moved or reinstalled) must recognize them. */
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

const record = { tag: 'v1.0.0', name: 'VODKA 1.0.0', publishedAt: '2026-01-01T00:00:00Z', prerelease: false }
const savedPreset = process.env.LAUNCHER_PORTS_DIR
let ports: string

async function makeManager(state: { portsDir: string | null; installed: Record<string, unknown> }) {
  writeFileSync(join(paths.userData, 'providers-state.json'), JSON.stringify(state))
  const pm = new ProviderManager({ gameDir: () => '', gameExe: () => '', gameReady: () => true, onChange: () => undefined })
  await pm.reloadConfig()
  return pm
}

const vodka = (pm: InstanceType<typeof ProviderManager>) => pm.getState().list.find((p) => p.id === 'vodka')!.installed

beforeEach(() => {
  delete process.env.LAUNCHER_PORTS_DIR
  paths.root = mkdtempSync(join(tmpdir(), 'ports-folder-'))
  paths.userData = join(paths.root, 'userData')
  ports = join(paths.root, 'moved', 'ports')
  mkdirSync(paths.userData, { recursive: true })
  mkdirSync(join(ports, 'vodka'), { recursive: true })
  writeFileSync(join(ports, 'vodka', 'vodka-launcher.exe'), 'MZ')
})

afterEach(() => {
  if (savedPreset !== undefined) process.env.LAUNCHER_PORTS_DIR = savedPreset
  rmSync(paths.root, { recursive: true, force: true })
})

describe('setPortsDir', () => {
  it('keeps the known version when the ports moved along with the launcher', async () => {
    const pm = await makeManager({ portsDir: join(paths.root, 'old', 'ports'), installed: { vodka: record } })
    expect(vodka(pm)).toBeNull()
    pm.setPortsDir(ports)
    expect(vodka(pm)).toEqual(record)
    expect(JSON.parse(readFileSync(join(ports, '.ignite-ports.json'), 'utf8'))).toEqual({ vodka: record })
  })

  it('reads the version from the folder index when the launcher has no record', async () => {
    writeFileSync(join(ports, '.ignite-ports.json'), JSON.stringify({ vodka: record, clancy: record }))
    const pm = await makeManager({ portsDir: null, installed: {} })
    pm.setPortsDir(ports)
    expect(vodka(pm)).toEqual(record)
    // listed in the index, but its folder is gone
    expect(pm.getState().list.find((p) => p.id === 'clancy')!.installed).toBeNull()
  })

  it('recognizes a port by its executable, with an unknown version', async () => {
    const pm = await makeManager({ portsDir: null, installed: {} })
    pm.setPortsDir(ports)
    expect(vodka(pm)).toMatchObject({ publishedAt: '' })
    expect(vodka(pm)!.tag).not.toBe('')
  })

  it('does not count an empty port folder, nor writes an index for it', async () => {
    rmSync(join(ports, 'vodka', 'vodka-launcher.exe'))
    const pm = await makeManager({ portsDir: null, installed: { vodka: record } })
    pm.setPortsDir(ports)
    expect(vodka(pm)).toBeNull()
    expect(existsSync(join(ports, '.ignite-ports.json'))).toBe(false)
  })
})

describe('checkUpdates', () => {
  it('takes in unrecorded ports of the current folder and keeps the recorded ones', async () => {
    const files = { clancy: 'Clancy Launcher.exe', 'victory-bogdy': 'VIctory-Bogdy-Launcher.exe', 'larp-more-better': 'larp-launcher.exe' }
    for (const [id, exe] of Object.entries(files)) {
      mkdirSync(join(ports, id), { recursive: true })
      writeFileSync(join(ports, id, exe), 'MZ')
    }
    const pm = await makeManager({ portsDir: ports, installed: { vodka: record, 'larp-more-better': record } })
    await pm.checkUpdates()
    const installed = Object.fromEntries(pm.getState().list.filter((p) => p.installed).map((p) => [p.id, p.installed!]))
    expect(Object.keys(installed).sort()).toEqual(['clancy', 'larp-more-better', 'victory-bogdy', 'vodka'])
    expect(installed.vodka).toEqual(record)
    expect(installed['larp-more-better']).toEqual(record)
    expect(installed.clancy.publishedAt).toBe('')
    expect(Object.keys(JSON.parse(readFileSync(join(ports, '.ignite-ports.json'), 'utf8'))).sort()).toEqual(Object.keys(installed).sort())
  })

  it('leaves a port alone while it is being installed or removed', async () => {
    const pm = await makeManager({ portsDir: ports, installed: {} })
    const tasks = (pm as unknown as { tasks: Map<string, unknown> }).tasks
    tasks.set('vodka', { kind: 'extract', fraction: null, done: 0, total: 0, tag: 'v1' })
    await pm.checkUpdates()
    expect(vodka(pm)).toBeNull()
    tasks.delete('vodka')
    await pm.checkUpdates()
    expect(vodka(pm)).not.toBeNull()
  })
})

describe('a port found under another folder name', () => {
  it('is used and removed in that folder, and remembered after a restart', async () => {
    mkdirSync(join(ports, 'Clancy-1.7.0'), { recursive: true })
    writeFileSync(join(ports, 'Clancy-1.7.0', 'Clancy Launcher.exe'), 'MZ')
    mkdirSync(join(ports, 'Clancy-1.7.0', 'bin'))
    writeFileSync(join(ports, 'Clancy-1.7.0', 'bin', 'clancy.exe'), 'MZ')
    const pm = await makeManager({ portsDir: ports, installed: { vodka: record } })
    await pm.checkUpdates()
    expect(pm.folderOf('clancy')).toBe(join(ports, 'Clancy-1.7.0'))

    const state = JSON.parse(readFileSync(join(paths.userData, 'providers-state.json'), 'utf8'))
    const again = await makeManager(state)
    expect(again.folderOf('clancy')).toBe(join(ports, 'Clancy-1.7.0'))
    await again.uninstall('clancy')
    expect(existsSync(join(ports, 'Clancy-1.7.0'))).toBe(false)
    expect(existsSync(join(ports, 'vodka', 'vodka-launcher.exe'))).toBe(true)
    expect(again.folderOf('clancy')).toBe(join(ports, 'clancy'))
  })
})

describe('version of a port taken in without one', () => {
  it('is found by its files, saved, and replaces the unknown version left by 1.0.16', async () => {
    mkdirSync(join(ports, 'victory-bogdy'), { recursive: true })
    writeFileSync(join(ports, 'victory-bogdy', 'VIctory-Bogdy-Launcher.exe'), 'x'.repeat(18))
    const release = (tag: string, size: number, publishedAt: string) => ({
      tag, name: tag, publishedAt, prerelease: false, notes: '', url: null,
      assets: [{ name: 'VIctory-Bogdy-Launcher.exe', url: 'https://example.invalid/' + tag, size }]
    })
    const releases = [release('launcher-v2.0.0', 20, '2026-12-17T00:00:00Z'), release('launcher-v1.8.0', 18, '2026-12-16T00:00:00Z')]
    writeFileSync(join(paths.userData, 'providers-releases.json'), JSON.stringify({ 'git.gtahub.st/ByBogdy/victory-bogdy': { etag: null, releases } }))
    const unknown = { tag: 'unknown version', name: 'unknown version', publishedAt: '', prerelease: false }
    const pm = await makeManager({ portsDir: ports, installed: { vodka: record, 'victory-bogdy': unknown } })
    await pm.checkUpdates()
    const bogdy = () => pm.getState().list.find((p) => p.id === 'victory-bogdy')!
    await vi.waitFor(() => expect(bogdy().installed!.tag).toBe('launcher-v1.8.0'))
    expect(bogdy()).toMatchObject({ updateAvailable: true, latestTag: 'launcher-v2.0.0' })
    expect(vodka(pm)).toEqual(record)
    expect(JSON.parse(readFileSync(join(ports, '.ignite-ports.json'), 'utf8'))['victory-bogdy'].tag).toBe('launcher-v1.8.0')
  })
})
