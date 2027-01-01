/**
 * Servers screen: the public AmericasM servers and the link that opens AmericasM on one of them.
 * Nothing is fetched until the screen is opened, and Ignite neither downloads nor installs AmericasM.
 */
import { existsSync } from 'node:fs'
import { app, shell } from 'electron'
import { t } from '../../shared/i18n'
import type { GameServer, ServerList } from '../../shared/ipc'
import { AMERICASM, fetchDirectory, joinLink } from './directory'

/** Coming back to the screen within a minute shows the same list; the refresh button always asks again. */
const KEEP_MS = 60_000

/** LAUNCHER_AMERICASM: another address (fake server of the E2E tests); only outside the package. */
function base(): string {
  return (!app.isPackaged ? process.env.LAUNCHER_AMERICASM?.replace(/\/+$/, '') : undefined) || AMERICASM
}

/** The program Windows opens americasm:// links with; false when there is none or it was deleted. */
async function isInstalled(): Promise<boolean> {
  const info = await app.getApplicationInfoForProtocol('americasm://connect').catch(() => null)
  return !!info?.path && existsSync(info.path)
}

export class AmericasmService {
  private servers: GameServer[] = []
  private checkedAt: number | null = null
  private failed = false
  private loading: Promise<void> | null = null

  /** The last list stays when a new one cannot be read. */
  async list(refresh: boolean): Promise<ServerList> {
    if (this.loading) await this.loading
    else if (refresh || this.failed || this.checkedAt === null || Date.now() - this.checkedAt > KEEP_MS) await this.load()
    return {
      servers: this.servers,
      checkedAt: this.checkedAt,
      error: this.failed ? t().servers.unavailable : null,
      installed: await isInstalled()
    }
  }

  private load(): Promise<void> {
    this.loading = fetchDirectory(base())
      .then(
        (servers) => {
          this.servers = servers
          this.checkedAt = Date.now()
          this.failed = false
        },
        (err: Error) => {
          console.warn('[americasm]', err.message)
          this.failed = true
        }
      )
      .finally(() => {
        this.loading = null
      })
    return this.loading
  }

  /** Opens AmericasM, which joins the server on its own. */
  async join(id: string): Promise<void> {
    const link = joinLink(id)
    if (!link) throw new Error(t().servers.invalidServer)
    if (!(await isInstalled())) throw new Error(t().servers.notInstalled)
    await shell.openExternal(link)
  }

  async openPage(page: 'site' | 'download'): Promise<void> {
    await shell.openExternal(page === 'download' ? `${AMERICASM}/download` : AMERICASM)
  }
}
