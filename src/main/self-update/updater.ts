/**
 * Auto update do launcher portable: confere as releases do GitHub, baixa o zip da versão nova em
 * data\update\, extrai e, ao reiniciar, um script do PowerShell troca os arquivos depois que o
 * launcher fecha (o exe em uso não pode ser sobrescrito) e abre a versão nova.
 *
 * Ao abrir, confere na hora e, se houver versão nova, baixa e reinicia sozinho (se nada estiver em
 * andamento; senão fica o botão "Reiniciar e atualizar"). As consultas seguintes só avisam.
 *
 * Só roda no build empacotado. Em dev, os testes ligam com LAUNCHER_SELF_UPDATE=1 e fixam a versão
 * (LAUNCHER_SELF_VERSION) e a pasta a atualizar (LAUNCHER_SELF_DIR); LAUNCHER_SELF_API_DOWN=1 finge a API
 * recusando, para testar o caminho pela página da release.
 */
import { spawn } from 'node:child_process'
import { accessSync, constants, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { formatBytes } from '../../shared/format'
import { t } from '../../shared/i18n'
import type { AppUpdateState } from '../../shared/ipc'
import { launcherDir } from '../data-dir'
import { freeSpace } from '../disk'
import { sha256File } from '../providers/checksum'
import type { RepoSource } from '../providers/config'
import { extractArchive } from '../providers/extract'
import { downloadAsset, fetchReleases, fetchSmallText, latestReleasePage, RateLimitError } from '../providers/github'
import { checksumFor, pickChecksumAsset, type ReleaseInfo } from '../providers/releases'
import {
  applyPowerShellArgs,
  compareVersions,
  parseApplyResult,
  pickUpdate,
  tagFromReleaseUrl,
  UPDATE_EXE,
  UPDATE_REPO,
  type UpdatePick,
  webRelease
} from './plan'

const SOURCE: RepoSource = { kind: 'github', origin: 'https://github.com', path: UPDATE_REPO, web: `https://github.com/${UPDATE_REPO}` }

/** depois, a cada 6 h com o launcher aberto (sem login, o GitHub dá 60 consultas por hora) */
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
/** consulta que falhou (sem rede, GitHub fora): tenta de novo antes das 6 h */
const RETRY_MS = 15 * 60 * 1000

const dev = (name: string): string | undefined => (!app.isPackaged ? process.env[name] : undefined)

/** Pronto para aplicar: guardado em data\update\ready.json, vale para a próxima abertura também. */
interface Ready {
  version: string
  tag: string
  /** raiz do pacote extraído */
  root: string
  url: string | null
}

export class SelfUpdater {
  readonly enabled = app.isPackaged || dev('LAUNCHER_SELF_UPDATE') === '1'
  readonly current = dev('LAUNCHER_SELF_VERSION') || app.getVersion()
  private status: AppUpdateState['status'] = 'idle'
  private version: string | null = null
  private fraction: number | null = null
  private error: string | null = null
  private checkedAt: number | null = null
  private updatedFrom: string | null = null
  private etag: string | null = null
  private releases: ReleaseInfo[] = []
  private ready: Ready | null = null
  private pageUrl: string | null = null
  private timer: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null
  private applying = false
  /** primeira consulta depois de abrir: a versão nova encontrada nela é aplicada na hora */
  private startup = true
  /** quando conferir de novo, se a última consulta falhou (o GitHub diz quando o limite volta) */
  private retryAt: number | null = null

  /**
   * `restartNow`: reinicia já para aplicar a versão baixada; devolve false se agora não dá (download
   * ou instalação em andamento, jogo aberto) e aí fica o botão.
   */
  constructor(
    private readonly onChange: () => void,
    private readonly restartNow: () => boolean
  ) {}

  private get dir(): string {
    return join(app.getPath('userData'), 'update')
  }

  /** Pasta do launcher que recebe os arquivos novos. */
  private get target(): string {
    return dev('LAUNCHER_SELF_DIR') || launcherDir()
  }

  getState(): AppUpdateState {
    return {
      current: this.current,
      status: this.enabled ? this.status : 'off',
      version: this.version,
      fraction: this.fraction,
      error: this.error,
      checkedAt: this.checkedAt,
      updatedFrom: this.updatedFrom,
      auto: this.enabled && this.startup
    }
  }

  private set(patch: { status: AppUpdateState['status']; error?: string | null }): void {
    this.status = patch.status
    if (patch.error !== undefined) this.error = patch.error
    this.onChange()
  }

  /** Lê o resultado da última troca de arquivos e o pacote já baixado; agenda as consultas. */
  init(): void {
    if (!this.enabled) return
    const resultFile = join(this.dir, 'result.json')
    if (existsSync(resultFile)) {
      const r = parseApplyResult(readFileSync(resultFile, 'utf8'))
      rmSync(resultFile, { force: true })
      if (r?.ok) this.updatedFrom = r.from
      else if (r) this.error = t().update.applyFailed(r.to, r.code)
      if (r?.ok) this.forgetPackage()
    }
    const ready = this.readReady()
    if (ready && compareVersions(ready.version, this.current) > 0) {
      this.ready = ready
      this.version = ready.version
      this.pageUrl = ready.url
      this.status = 'ready'
    } else if (ready) this.forgetPackage()
    void this.check()
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private schedule(): void {
    this.dispose()
    const wait = this.retryAt ? Math.max(30_000, Math.min(CHECK_EVERY_MS, this.retryAt - Date.now())) : CHECK_EVERY_MS
    this.timer = setTimeout(() => void this.check(), wait)
  }

  /** Confere as releases e baixa a versão nova, se houver. Uma consulta por vez. */
  check(): Promise<void> {
    if (!this.enabled) return Promise.resolve()
    this.running ??= this.run().finally(() => {
      this.running = null
      const startup = this.startup
      this.startup = false
      // aberto agora e a versão nova já está aqui: reinicia sem esperar o clique
      if (startup && this.status === 'ready' && this.restartNow()) return
      if (startup) this.onChange()
      this.schedule()
    })
    return this.running
  }

  private async run(): Promise<void> {
    if (this.status !== 'ready') this.set({ status: 'checking', error: null })
    let pick: UpdatePick | null
    this.retryAt = null
    try {
      // testes: a API recusando, como quando o GitHub limita as consultas
      if (dev('LAUNCHER_SELF_API_DOWN') === '1') throw new Error('API (teste)')
      const r = await fetchReleases(SOURCE, this.etag)
      if (!r.notModified) {
        this.etag = r.etag
        this.releases = r.releases
      }
      this.checkedAt = Date.now()
      pick = pickUpdate(this.releases, this.current)
    } catch (err) {
      // a API recusou (o limite de 60 consultas por hora sem login é do computador todo, e os ports também
      // gastam): a página da release mais nova não gasta o limite e basta para achar a versão
      try {
        pick = await this.pickFromWeb()
        this.checkedAt = Date.now()
      } catch {
        this.retryAt = err instanceof RateLimitError ? err.retryAt + 30_000 : Date.now() + RETRY_MS
        if (this.status !== 'ready') this.set({ status: 'error', error: t().update.failed((err as Error).message) })
        return
      }
    }
    this.pageUrl = pick?.release.url ?? null
    if (!pick) {
      this.version = null
      this.forgetPackage()
      this.set({ status: 'idle', error: null })
      return
    }
    // já baixada (ou outra mais nova chegou: baixa a mais nova)
    if (this.ready?.version === pick.version) {
      this.set({ status: 'ready' })
      return
    }
    try {
      await this.download(pick)
    } catch (err) {
      this.fraction = null
      this.set({ status: 'error', error: t().update.failed((err as Error).message) })
    }
  }

  /** A release mais nova pela página do GitHub (sem a API). */
  private async pickFromWeb(): Promise<UpdatePick | null> {
    const tag = tagFromReleaseUrl(await latestReleasePage(UPDATE_REPO), UPDATE_REPO)
    if (!tag) throw new Error('releases/latest')
    return pickUpdate([webRelease(UPDATE_REPO, tag)], this.current)
  }

  private async download(pick: UpdatePick): Promise<void> {
    const dir = this.target
    try {
      accessSync(dir, constants.W_OK)
    } catch {
      throw new Error(t().update.folderReadOnly(dir))
    }
    // zip + extraído + margem
    const needed = pick.asset.size * 3
    const free = needed > 0 ? await freeSpace(app.getPath('userData')) : null
    if (free !== null && free < needed) throw new Error(t().update.lowSpace(formatBytes(needed), formatBytes(free)))

    this.forgetPackage()
    this.version = pick.version
    this.fraction = 0
    this.set({ status: 'downloading', error: null })
    await mkdir(this.dir, { recursive: true })
    const zip = join(this.dir, 'package.zip')
    const abort = new AbortController()
    try {
      let last = 0
      await downloadAsset(
        pick.asset.url,
        SOURCE,
        zip,
        pick.asset.size,
        (p) => {
          this.fraction = p.total ? p.done / p.total : null
          // avisa a tela no máximo 4× por segundo
          const now = Date.now()
          if (now - last > 250) {
            last = now
            this.onChange()
          }
        },
        abort.signal
      )
      const sums = pickChecksumAsset(pick.release, pick.asset.name)
      if (sums) {
        const expected = checksumFor(await fetchSmallText(sums.url, SOURCE), pick.asset.name, sums.name.toLowerCase().endsWith('.sha256'))
        if (expected && (await sha256File(zip)) !== expected) throw new Error(t().update.checksumMismatch)
      }
      const root = await extractArchive(zip, join(this.dir, 'staging'))
      if (!existsSync(join(root, UPDATE_EXE))) throw new Error(t().update.noExe(UPDATE_EXE))
      this.ready = { version: pick.version, tag: pick.release.tag, root, url: pick.release.url }
      writeFileSync(join(this.dir, 'ready.json'), JSON.stringify(this.ready))
      this.fraction = null
      this.set({ status: 'ready', error: null })
    } catch (err) {
      this.forgetPackage()
      throw err
    } finally {
      await rm(zip, { force: true }).catch(() => undefined)
    }
  }

  private readReady(): Ready | null {
    try {
      const r = JSON.parse(readFileSync(join(this.dir, 'ready.json'), 'utf8')) as Ready
      return typeof r.version === 'string' && typeof r.root === 'string' && existsSync(join(r.root, UPDATE_EXE)) ? r : null
    } catch {
      return null
    }
  }

  /** Apaga o pacote baixado (outra versão saiu, ou já foi aplicado). */
  private forgetPackage(): void {
    this.ready = null
    rmSync(join(this.dir, 'ready.json'), { force: true })
    rmSync(join(this.dir, 'staging'), { recursive: true, force: true })
  }

  get isReady(): boolean {
    return this.ready !== null && !this.applying
  }

  /**
   * Deixa o script esperando o launcher fechar para trocar os arquivos. `relaunch`: abre a versão
   * nova depois (no "Reiniciar e atualizar"); fechando o launcher normalmente, só troca.
   * Devolve false se não havia o que aplicar.
   */
  apply(relaunch: boolean): boolean {
    if (!this.ready || this.applying) return false
    this.applying = true
    const dst = this.target
    const args = applyPowerShellArgs({
      pid: process.pid,
      src: this.ready.root,
      staging: join(this.dir, 'staging'),
      dst,
      exe: join(dst, UPDATE_EXE),
      result: join(this.dir, 'result.json'),
      from: this.current,
      to: this.ready.version,
      relaunch: relaunch && dev('LAUNCHER_SELF_NO_RELAUNCH') !== '1'
    })
    rmSync(join(this.dir, 'ready.json'), { force: true })
    const sys = join(process.env.SystemRoot || 'C:\\Windows', 'System32')
    const ps = join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    // o PowerShell sem console (spawn "detached") sai sem rodar nada; o "start" do cmd dá um console
    // próprio (minimizado; o script ainda esconde a janela) e o deixa fora da árvore do launcher,
    // então ele continua quando o launcher fecha
    const child = spawn(join(sys, 'cmd.exe'), ['/d', '/c', 'start', '""', '/min', ps, ...args], { detached: true, stdio: 'ignore', windowsHide: true })
    child.unref()
    return true
  }

  /** Página da release nova (ou a lista de releases). */
  get page(): string {
    return this.ready?.url ?? this.pageUrl ?? `${SOURCE.web}/releases`
  }
}

