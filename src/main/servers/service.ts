/**
 * Servers screen: the public servers of the multiplayer mods, and the link that opens the mod on one of them.
 * Nothing is fetched until the screen is opened, and Ignite neither downloads nor installs any of the mods.
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, shell } from 'electron'
import { t } from '../../shared/i18n'
import type { ServerList } from '../../shared/ipc'
import { byPlayers, fetchDirectory, MULTIPLAYERS, type ListedServer, type Multiplayer } from './directory'

/** Coming back to the screen within a minute shows the same lists; the refresh button always asks again. */
const KEEP_MS = 60_000

/** LAUNCHER_SERVERS: fake server of the E2E tests, one path per mod; only outside the package. */
function directoryUrl(mod: Multiplayer): string {
  const base = !app.isPackaged ? process.env.LAUNCHER_SERVERS?.replace(/\/+$/, '') : undefined
  return base ? `${base}/${mod.id}` : mod.directory
}

/** The folder LeonidaMP's installer wrote to the registry; null = not installed. */
function leonidampFolder(): Promise<string | null> {
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\LeonidaMP Launcher'
  return new Promise((resolve) => {
    execFile('reg.exe', ['query', key, '/v', 'InstallLocation'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      resolve(err ? null : (/REG_SZ\s+"?([^"\r\n]+)/.exec(String(out))?.[1].trim() ?? null))
    })
  })
}

/** LeonidaMP has no link, so its launcher is found by where its installer puts it (the portable one cannot be). */
async function leonidampExe(): Promise<string | null> {
  const exe = 'LeonidaMP-Launcher.exe'
  const usual = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'LeonidaMP Launcher', exe) : null
  if (usual && existsSync(usual)) return usual
  const folder = await leonidampFolder()
  return folder && existsSync(join(folder, exe)) ? join(folder, exe) : null
}

/** The mod's program on this PC; null when there is none or it was deleted. */
async function programOf(mod: Multiplayer): Promise<string | null> {
  if (!mod.protocol) return leonidampExe()
  const info = await app.getApplicationInfoForProtocol(mod.protocol).catch(() => null)
  return info?.path && existsSync(info.path) ? info.path : null
}

export class ServersService {
  /** last list read from each mod; it stays when a new one cannot be read */
  private readonly lists = new Map<string, ListedServer[]>()
  private readonly failed = new Set<string>()
  private checkedAt: number | null = null
  private loading: Promise<void> | null = null

  async list(refresh: boolean): Promise<ServerList> {
    if (this.loading) await this.loading
    else if (refresh || this.failed.size > 0 || this.checkedAt === null || Date.now() - this.checkedAt > KEEP_MS) await this.load()
    const programs = await Promise.all(MULTIPLAYERS.map(programOf))
    const failed = MULTIPLAYERS.filter((m) => this.failed.has(m.id)).map((m) => m.name)
    return {
      servers: [...this.lists.values()].flatMap((list) => list.map((s) => s.server)).sort(byPlayers),
      checkedAt: this.checkedAt,
      error: failed.length ? t().servers.unavailable(failed.join(', ')) : null,
      mods: MULTIPLAYERS.map((m, i) => ({ id: m.id, name: m.name, installed: programs[i] !== null, direct: m.protocol !== null }))
    }
  }

  /** One site that is down does not hold the others. */
  private load(): Promise<void> {
    this.loading = Promise.all(
      MULTIPLAYERS.map((mod) =>
        fetchDirectory(mod, directoryUrl(mod)).then(
          (list) => {
            this.lists.set(mod.id, list)
            this.failed.delete(mod.id)
            this.checkedAt = Date.now()
          },
          (err: Error) => {
            console.warn('[servers]', mod.id, err.message)
            this.failed.add(mod.id)
          }
        )
      )
    )
      .then(() => undefined)
      .finally(() => {
        this.loading = null
      })
    return this.loading
  }

  /** Opens the mod's program, which joins the server on its own (LeonidaMP only opens: the player picks it there). */
  async join(id: string): Promise<void> {
    const mod = MULTIPLAYERS.find((m) => id.startsWith(`${m.id}:`))
    const found = mod && this.lists.get(mod.id)?.find((s) => s.server.id === id)
    if (!mod || !found) throw new Error(t().servers.invalidServer)
    const program = await programOf(mod)
    if (!program) throw new Error(t().servers.notInstalled(mod.name))
    if (found.link) return shell.openExternal(found.link)
    const problem = await shell.openPath(program)
    if (problem) throw new Error(problem)
  }

  async openPage(id: string, page: 'site' | 'download'): Promise<void> {
    const mod = MULTIPLAYERS.find((m) => m.id === id)
    if (!mod) throw new Error(t().servers.invalidServer)
    await shell.openExternal(mod[page])
  }
}
