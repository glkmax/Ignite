/** `unless` in a beforePlay step, with the real Suspect entry: the launcher's settings get the game folder, or nothing is touched. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const paths = { root: '', userData: '' }
vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: (name: string) => (name === 'userData' ? paths.userData : paths.root), getAppPath: () => process.cwd() },
  net: { fetch: () => Promise.reject(new Error('offline in tests')) },
  screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ size: { width: 1920, height: 1080 }, scaleFactor: 1 }) }
}))
const started = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('./runner', async (original) => ({ ...(await original<typeof import('./runner')>()), runDetached: started }))

const { ProviderManager } = await import('./provider-manager')
const GAME = 'D:\\Games\\GTA VI'
const config = (): string => join(paths.root, 'Suspect', 'launcher', 'config.json')

async function play(): Promise<void> {
  const pm = new ProviderManager({ gameDir: () => GAME, gameExe: () => `${GAME}\\game_scarlett_master.exe`, gameReady: () => true, onChange: () => undefined })
  await pm.reloadConfig()
  await pm.play(0)
  pm.dispose()
}

beforeEach(() => {
  started.mockClear()
  paths.root = mkdtempSync(join(tmpdir(), 'unless-'))
  paths.userData = join(paths.root, 'userData')
  vi.stubEnv('LOCALAPPDATA', paths.root)
  mkdirSync(paths.userData)
  mkdirSync(join(paths.root, 'ports', 'suspect'), { recursive: true })
  const installed = { suspect: { tag: 'v3.3.1', name: 'v3.3.1', publishedAt: '2027-01-01T00:00:00Z', prerelease: false } }
  writeFileSync(join(paths.userData, 'providers-state.json'), JSON.stringify({ portsDir: join(paths.root, 'ports'), selected: 'suspect', installed }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(paths.root, { recursive: true, force: true })
})

it('writes the game folder and keeps what the launcher had there', async () => {
  await play()
  expect(JSON.parse(readFileSync(config(), 'utf8'))).toEqual({ game_dir: GAME })
  writeFileSync(config(), JSON.stringify({ lang: 'es', game_dir: 'E:\\old' }))
  await play()
  expect(JSON.parse(readFileSync(config(), 'utf8'))).toEqual({ lang: 'es', game_dir: GAME })
  expect(started).toHaveBeenCalledTimes(2)
})

it('makes no folder while the one of 2.x is there, and still plays', async () => {
  mkdirSync(join(paths.root, 'VIctorySuspect'))
  await play()
  expect(existsSync(join(paths.root, 'Suspect'))).toBe(false)
  expect(started).toHaveBeenCalledTimes(1)
})
