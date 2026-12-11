import { spawn } from 'node:child_process'
import { existsSync, statSync, unwatchFile, watchFile } from 'node:fs'
import { mkdir, readdir, readFile, rm, rmdir, statfs } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { app } from 'electron'
import { formatBytes } from '../../shared/format'
import { TEST_MAGNET, type GameConfig } from '../../shared/game.config'
import { t } from '../../shared/i18n'
import type { GameState, Phase, ProgressInfo, StepInfo, VerifyResult } from '../../shared/ipc'
import { runPipeline } from '../post-install/pipeline'
import { isUnder, planTouchedPaths } from '../post-install/plan'
import { fileNameFromUrl } from '../post-install/steps/download'
import { loadSteps, peekPlan, peekSteps, planAvailable, planFile, planProblem } from '../post-install/plan-file'
import { flushState, loadState, saveState, type PersistedState } from '../state'
import { Aria2Process } from './aria2-process'
import { STATUS_KEYS, type Aria2File, type Aria2Rpc, type Aria2Status } from './aria2-rpc'
import { EtaEstimator } from './eta'
import { magnetLength } from './magnet'
import { freeSpace } from '../disk'
import { mapStatus } from './status-map'
import { fileSize, stillToAllocate } from './allocation'
import { findSavedTorrent, parseTorrent, verifyTorrent } from './verify'

export interface ManagerHooks {
  onState(state: GameState): void
  onProgress(progress: ProgressInfo): void
}

const POLL_MS = 1000

function safeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'Jogo'
}

/**
 * Máquina de estados do download. Única fonte da verdade: o renderer só pede ações
 * e recebe o estado pronto.
 */
export class DownloadManager {
  private readonly aria = new Aria2Process()
  private persisted: PersistedState = loadState()
  private gid: string | null = null
  private isMetadata = false
  private pollTimer: NodeJS.Timeout | null = null
  private polling = false
  private readonly eta = new EtaEstimator()
  private phase: Phase = 'idle'
  private progress: ProgressInfo | null = null
  private steps: StepInfo[] = peekSteps().map((s) => ({ id: s.id, label: s.label, status: 'pending' }))
  /** função: o texto é gerado ao montar o estado, no idioma atual */
  private error: (() => string) | null = null
  /**
   * Jogo baixado, mas sem plano (sem install.json local e sem plano incluído): os passos esperam. Com o executável
   * na pasta, fica pronto para jogar com um aviso; sem ele, erro com "tentar de novo". O plano chegando, segue.
   */
  private planWaiting = false
  private diskChecked = false
  private userPaused = false
  private cancelling = false
  /** pipeline pós-download em andamento: cancelável sem esperar o passo terminar */
  private postAbort: AbortController | null = null
  private postRun: Promise<void> | null = null
  private ticksSinceSave = 0
  /** verificação dos arquivos em andamento: parável a qualquer momento */
  private verifyAbort: AbortController | null = null
  private verifyResult: VerifyResult | null = null
  /** índices (1 = primeiro) dos arquivos do torrent que a última verificação achou errados */
  private repairCandidates: number[] = []
  /** fila de operações: evita pausar e retomar ao mesmo tempo */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly config: GameConfig,
    private readonly hooks: ManagerHooks
  ) {}

  // ---------- leitura ----------

  get magnet(): string {
    if (this.config.magnet) return this.config.magnet
    const fromPlan = peekPlan().magnet
    if (fromPlan) return fromPlan
    if (!app.isPackaged && process.env.LAUNCHER_TEST_MAGNET === '1') return TEST_MAGNET
    return ''
  }

  get installDir(): string {
    // só em dev/testes: pasta temporária para não mexer na instalação real
    if (!app.isPackaged && process.env.LAUNCHER_INSTALL_DIR) return process.env.LAUNCHER_INSTALL_DIR
    return this.persisted.installDir ?? join(this.defaultInstallParent, this.folderName)
  }

  /**
   * Pasta do jogo: a que o torrent cria dentro da escolhida (o aria2 põe um torrent de várias pastas em
   * <escolhida>\<nome do torrent>), ou a escolhida quando não há essa pasta. É o {game} do install.json, onde
   * fica o executável e para onde os ports apontam. O aria2 sempre baixa na escolhida (installDir).
   */
  get gameDir(): string {
    const sub = this.persisted.gameSubdir
    return sub ? join(this.installDir, sub) : this.installDir
  }

  /** Onde o seletor de pasta abre na primeira vez. */
  get defaultInstallParent(): string {
    return join(app.getPath('home'), 'Games')
  }

  private get folderName(): string {
    return safeFolderName(this.config.installFolderName || this.config.name)
  }

  /**
   * Caminho escolhido na janela "Salvar como" (GameVI é só a sugestão; o jogador pode renomear).
   * Limpa caracteres inválidos do nome e recusa a raiz do disco ou um arquivo existente.
   */
  resolveInstallDir(chosen: string): string {
    const name = safeFolderName(basename(chosen))
    const dir = join(dirname(chosen), name)
    if (resolve(dir) === resolve(dirname(dir))) throw new Error(t().download.pickFolderNotRoot)
    if (existsSync(dir) && !statSync(dir).isDirectory()) throw new Error(t().download.fileExists(name))
    return dir
  }

  /** Testes passam a pasta por variável de ambiente e pulam o seletor. */
  get presetInstallDir(): string | null {
    return !app.isPackaged && process.env.LAUNCHER_INSTALL_DIR ? process.env.LAUNCHER_INSTALL_DIR : null
  }

  get phaseNow(): Phase {
    return this.phase
  }

  getState(): GameState {
    return {
      phase: this.phase,
      gameName: this.config.name,
      tagline: this.config.tagline,
      installDir: this.gameDir,
      progress: this.progress,
      steps: this.steps,
      error: this.error ? this.error() : null,
      speedLimitKiB: this.persisted.speedLimitKiB,
      videoCredit: { label: this.config.videoCredit.label(), url: this.config.videoCredit.url },
      executableName: basename(this.config.executable),
      adopted: this.persisted.adopted,
      planProblem: this.phase === 'unconfigured' || (this.planWaiting && this.phase === 'ready') ? planProblem() : null,
      size: this.size,
      verify: {
        available: this.verifyAvailable,
        result: this.verifyResult,
        repairing: this.persisted.repairFiles !== null
      }
    }
  }

  /** .torrent salvo pelo aria2 na pasta do jogo (metadados do magnet); null = infoHash ainda desconhecido */
  private get torrentPath(): string | null {
    return this.persisted.infoHash ? join(this.installDir, `${this.persisted.infoHash}.torrent`) : null
  }

  /** Jogo baixado pelo launcher (não "Já tenho o jogo") com o .torrent ainda na pasta. */
  private get verifyAvailable(): boolean {
    const file = this.torrentPath
    return this.persisted.download === 'complete' && !this.persisted.adopted && file !== null && existsSync(file)
  }

  /** Real (metadados do torrent) > xl do magnet > estimativa do game.config. */
  get size(): { bytes: number; exact: boolean } | null {
    const real = this.progress?.totalBytes || this.persisted.lastProgress?.total || 0
    if (real > 0) return { bytes: real, exact: true }
    const xl = magnetLength(this.magnet)
    if (xl) return { bytes: xl, exact: true }
    return this.config.estimatedSize > 0 ? { bytes: this.config.estimatedSize, exact: false } : null
  }


  // ---------- ciclo de vida ----------

  /**
   * install.json editado com o launcher aberto: com o link certo, sai de "não configurado"; com erro, a tela
   * mostra o novo motivo. Só mexe nessas duas fases (no meio de um download, nada muda).
   */
  private watchPlan(): void {
    const file = planFile()
    unwatchFile(file)
    watchFile(file, { interval: 1500 }, () => this.planChanged())
  }

  /** O plano mudou (install.json editado, criado ou apagado): mesma regra do watchPlan. */
  planChanged(): void {
    if (this.planWaiting && planAvailable() && (this.phase === 'ready' || this.phase === 'error')) {
      void this.runPostInstall()
      return
    }
    if (this.phase === 'unconfigured' && this.magnet) this.setPhase('idle')
    else if (this.phase === 'idle' && !this.magnet) this.setPhase('unconfigured')
    else if (this.phase === 'unconfigured') this.hooks.onState(this.getState())
  }

  async init(): Promise<void> {
    const saved = this.persisted.download
    if (saved === 'complete') {
      if (this.persisted.adopted) this.finishAdopted()
      else {
        if (this.persisted.gameSubdir === undefined) await this.detectGameDir(true)
        await this.runPostInstall()
      }
      return
    }
    this.watchPlan()
    if (!this.magnet) {
      this.setPhase('unconfigured')
      return
    }
    if (saved === 'downloading' || saved === 'paused') {
      // nunca baixa sozinho ao abrir: carrega pausado e o jogador decide quando retomar
      await this.enqueue(() => this.addFromDisk(true))
      return
    }
    this.setPhase('idle')
  }

  async shutdown(): Promise<void> {
    this.verifyAbort?.abort()
    this.stopPolling()
    flushState()
    await this.aria.stop()
  }

  // ---------- ações ----------

  start(): Promise<void> {
    return this.enqueue(async () => {
      if (this.phase === 'error') return this.retry()
      if (this.phase !== 'idle') return
      if (!this.magnet) throw new Error(t().download.notConfigured)
      // antes de começar do zero: cabe no disco? (o tamanho real é conferido de novo quando o torrent informar)
      // a estimativa é do jogo real: com o magnet de teste (dev) ela não bloqueia
      const size = this.size
      if (size && this.persisted.download === 'none' && (size.exact || this.config.magnet || peekPlan().magnet)) {
        const free = await freeSpace(this.installDir)
        if (free !== null && free < size.bytes * 1.02) {
          throw new Error(t().download.notEnoughSpaceStart(formatBytes(size.bytes), size.exact, formatBytes(free)))
        }
      }
      await this.addFromDisk(false)
    })
  }

  pause(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.gid || (this.phase !== 'downloading' && this.phase !== 'resolving')) return
      this.userPaused = true
      this.setPhase('paused')
      const p = this.progress
      this.persist({
        download: 'paused',
        ...(p && p.totalBytes > 0 ? { lastProgress: { completed: p.completedBytes, total: p.totalBytes } } : {})
      })
      await this.rpc().call('aria2.forcePause', this.gid)
      this.progress = this.progress ? { ...this.progress, speed: 0, eta: null } : null
      this.eta.reset()
      this.stopPolling()
    })
  }

  resume(): Promise<void> {
    return this.enqueue(async () => {
      if (this.phase !== 'paused') return
      this.userPaused = false
      this.persist({ download: 'downloading' })
      if (this.aria.running && this.gid) {
        await this.rpc().call('aria2.unpause', this.gid)
        this.setPhase(this.isMetadata ? 'resolving' : 'downloading')
        this.startPolling()
      } else {
        await this.addFromDisk(false)
      }
    })
  }

  /** Para o download e apaga o que foi baixado (apenas arquivos do torrent, dentro da pasta). */
  cancel(): Promise<void> {
    // passos pós-download (extras) ou erro depois de baixar: não há o que apagar, só sair do estado
    if (this.phase === 'postInstall' || (this.phase === 'error' && this.persisted.download === 'complete')) {
      return this.cancelPostInstall()
    }
    return this.enqueue(async () => {
      if (this.phase !== 'downloading' && this.phase !== 'paused' && this.phase !== 'resolving' && this.phase !== 'error') return
      if (this.persisted.repairFiles) return this.stopRepair()
      this.cancelling = true
      this.stopPolling()
      const dir = this.installDir
      let files: Aria2File[] = []
      let torrentName: string | undefined
      if (this.gid && this.aria.running) {
        try {
          files = await this.rpc().call<Aria2File[]>('aria2.getFiles', this.gid)
          const st = await this.rpc().call<Aria2Status>('aria2.tellStatus', this.gid, ['bittorrent'])
          torrentName = st.bittorrent?.info?.name
          await this.rpc().call('aria2.forceRemove', this.gid)
          await this.rpc().call('aria2.removeDownloadResult', this.gid).catch(() => undefined)
        } catch {
          // download já não existe no aria2; segue limpando o disco
        }
      }
      await this.aria.stop()
      const root = resolve(dir) + sep
      const inside = (p: string): boolean => resolve(p).startsWith(root)
      const targets = new Set<string>()
      for (const f of files) if (f.path && inside(f.path)) targets.add(resolve(f.path))
      if (torrentName) targets.add(resolve(dir, `${torrentName}.aria2`))
      if (this.persisted.infoHash) targets.add(resolve(dir, `${this.persisted.infoHash}.torrent`))
      for (const t of targets) await rm(t, { force: true }).catch(() => undefined)
      // remove pastas que ficaram vazias, de dentro para fora
      const dirs = [...new Set([...targets].map((t) => dirname(t)))].sort((a, b) => b.length - a.length)
      for (const d of dirs) if (inside(d + sep) && d !== resolve(dir)) await rmdir(d).catch(() => undefined)

      this.gid = null
      this.isMetadata = false
      this.progress = null
      this.error = null
      this.userPaused = false
      this.diskChecked = false
      this.eta.reset()
      this.persist({ download: 'none', infoHash: null, lastProgress: null, gameSubdir: undefined })
      this.cancelling = false
      this.setPhase(this.magnet ? 'idle' : 'unconfigured')
    })
  }

  /** Interrompe os passos pós-download e volta ao início; os arquivos da pasta ficam como estão. */
  private async cancelPostInstall(): Promise<void> {
    this.postAbort?.abort()
    await this.postRun?.catch(() => undefined)
    this.error = null
    this.progress = null
    this.steps = peekSteps().map((s) => ({ id: s.id, label: s.label, status: 'pending' }))
    this.persist({ download: 'none', adopted: false, stepsDone: [], infoHash: null, lastProgress: null, gameSubdir: undefined })
    this.setPhase(this.magnet ? 'idle' : 'unconfigured')
    this.emitState()
  }

  /** Recebe o caminho escolhido no seletor e grava como pasta de instalação. */
  setInstallDir(chosen: string): string {
    if (this.phase !== 'idle' && this.phase !== 'unconfigured') throw new Error(t().download.cantChangeFolder)
    const dir = this.resolveInstallDir(chosen)
    this.persist({ installDir: dir })
    this.emitState()
    return dir
  }

  /**
   * Procura o executável na pasta escolhida ou em uma subpasta direta
   * (o jogador às vezes escolhe a pasta de cima). Devolve a pasta do jogo ou null.
   */
  async findGameFolder(chosen: string): Promise<string | null> {
    const exe = this.config.executable
    if (!exe) return null
    if (existsSync(join(chosen, exe))) return chosen
    try {
      const entries = await readdir(chosen, { withFileTypes: true })
      for (const e of entries) {
        if (e.isDirectory() && existsSync(join(chosen, e.name, exe))) return join(chosen, e.name)
      }
    } catch {
      // pasta sem permissão de leitura: trata como não encontrada
    }
    return null
  }

  /** "Já tenho o jogo": pula o download e segue para os passos pós-instalação. */
  adoptExisting(dir: string): Promise<void> {
    return this.enqueue(() => this.skipDownload(dir, true))
  }

  /**
   * Pasta escolhida sem o executável: pula só o download do jogo e roda os passos
   * pós-download (baixar o exe, extras) dentro dessa mesma pasta. Se ela é a pasta onde o aria2 baixou o jogo
   * (tem o <infoHash>.torrent e a pasta do torrent dentro), os passos vão para a pasta do torrent, junto do jogo.
   */
  completeFromFolder(chosen: string): Promise<void> {
    return this.enqueue(async () => {
      const dir = this.resolveInstallDir(chosen)
      await this.skipDownload(dir, false, await findSavedTorrent(dir))
    })
  }

  private async skipDownload(dir: string, adopted: boolean, torrent: { infoHash: string; rootFolder: string } | null = null): Promise<void> {
    if (!['idle', 'unconfigured', 'error'].includes(this.phase) || this.persisted.download === 'complete') {
      throw new Error(t().download.stopBeforeAdopt)
    }
    // erro no meio de um download: solta o torrent antes de trocar de pasta
    if (this.gid && this.aria.running) await this.rpc().call('aria2.forceRemove', this.gid).catch(() => undefined)
    this.gid = null
    this.stopPolling()
    await this.aria.stop()
    this.error = null
    this.progress = null
    this.persist({
      installDir: dir,
      download: 'complete',
      adopted,
      stepsDone: [],
      infoHash: torrent?.infoHash ?? null,
      lastProgress: null,
      gameSubdir: torrent?.rootFolder ?? ''
    })
    if (adopted) this.finishAdopted()
    // sem await: a fila de operações fica livre e o jogador pode cancelar o passo em andamento
    else void this.runPostInstall()
  }

  /** Jogo que o jogador já tinha: os passos pós-download (baixar, extrair) não se aplicam, vai direto para pronto. */
  private finishAdopted(): void {
    this.steps = peekSteps().map((s) => ({ id: s.id, label: s.label, status: 'done', fraction: 1 }))
    this.error = null
    this.setPhase('ready')
  }

  /** Desvincula a instalação (não apaga nada do disco) e volta ao início. */
  forget(): Promise<void> {
    return this.enqueue(async () => {
      if (this.phase !== 'ready' && !(this.phase === 'error' && this.persisted.download === 'complete')) return
      this.progress = null
      this.error = null
      this.steps = peekSteps().map((s) => ({ id: s.id, label: s.label, status: 'pending' }))
      this.persist({ installDir: null, download: 'none', adopted: false, stepsDone: [], infoHash: null, lastProgress: null, gameSubdir: undefined })
      this.setPhase(this.magnet ? 'idle' : 'unconfigured')
    })
  }

  /**
   * "Verificar arquivos": relê o jogo do disco e confere o SHA-1 de cada pedaço com o .torrent. Não muda nada;
   * o que estiver errado fica para o "Reparar". Arquivos que os passos de instalação movem, apagam ou baixam
   * por cima mudam de propósito e não entram na conta.
   */
  async verify(): Promise<void> {
    const job = await this.enqueue(async () => {
      if (this.phase !== 'ready' || !this.verifyAvailable || !this.torrentPath) throw new Error(t().download.verifyUnavailable)
      const torrent = parseTorrent(await readFile(this.torrentPath))
      const dir = this.installDir
      const touched = planTouchedPaths(peekPlan().steps, this.gameDir, fileNameFromUrl)
      const abort = new AbortController()
      this.verifyAbort = abort
      this.verifyResult = null
      this.repairCandidates = []
      this.eta.reset()
      this.progress = { fraction: 0, completedBytes: 0, totalBytes: torrent.totalLength, speed: 0, eta: null, peers: 0, seeders: 0 }
      this.setPhase('verifying')
      this.hooks.onProgress(this.progress)
      let lastAt = Date.now()
      let lastBytes = 0
      const run = verifyTorrent(torrent, dir, {
        signal: abort.signal,
        skip: (abs) => isUnder(abs, touched),
        onProgress: (checked, total) => {
          const now = Date.now()
          if (now - lastAt < 500 && checked < total) return
          const speed = this.eta.push(((checked - lastBytes) * 1000) / Math.max(now - lastAt, 1))
          lastAt = now
          lastBytes = checked
          this.progress = {
            fraction: total > 0 ? checked / total : 1,
            completedBytes: checked,
            totalBytes: total,
            speed,
            eta: this.eta.eta(total - checked),
            peers: 0,
            seeders: 0
          }
          this.hooks.onProgress(this.progress)
        }
      })
      return { run, torrent, abort }
    })
    // a verificação leva minutos: fora da fila, para "Parar" e fechar o launcher responderem na hora
    try {
      const checks = await job.run
      const bad = checks.flatMap((c, i) => (c === 'damaged' || c === 'missing' ? [i] : []))
      this.repairCandidates = bad.map((i) => i + 1)
      this.verifyResult = {
        checkedAt: Date.now(),
        files: checks.filter((c) => c !== 'pad' && c !== 'skipped').length,
        damaged: checks.filter((c) => c === 'damaged').length,
        missing: checks.filter((c) => c === 'missing').length,
        skipped: checks.filter((c) => c === 'skipped').length,
        repairBytes: bad.reduce((acc, i) => acc + job.torrent.files[i].length, 0),
        sample: bad.slice(0, 5).map((i) => job.torrent.files[i].path)
      }
    } catch (err) {
      if (!job.abort.signal.aborted) {
        this.finishVerify()
        throw new Error(t().download.verifyFailed((err as Error).message))
      }
    }
    this.finishVerify()
  }

  private finishVerify(): void {
    this.verifyAbort = null
    this.progress = null
    this.eta.reset()
    this.setPhase('ready')
    this.emitState()
  }

  /** Para a verificação; o jogo continua pronto, sem resultado. */
  verifyCancel(): void {
    this.verifyAbort?.abort()
  }

  /**
   * Baixa de novo só os arquivos que a verificação achou errados (o aria2 confere os pedaços e busca os que
   * falham) e, no fim, roda de novo todos os passos de instalação: eles podem ter mudado esses arquivos.
   */
  repair(): Promise<void> {
    return this.enqueue(async () => {
      if (this.phase !== 'ready' || this.repairCandidates.length === 0 || !this.verifyAvailable) {
        throw new Error(t().download.repairUnavailable)
      }
      this.verifyResult = null
      this.persist({ download: 'downloading', stepsDone: [], repairFiles: this.repairCandidates, lastProgress: null })
      this.repairCandidates = []
      this.progress = null
      await this.addFromDisk(false)
    })
  }

  /** Cancelar no meio do reparo: não apaga o jogo; solta o torrent e roda os passos de instalação de novo. */
  private async stopRepair(): Promise<void> {
    this.cancelling = true
    this.stopPolling()
    if (this.gid && this.aria.running) {
      await this.rpc().call('aria2.forceRemove', this.gid).catch(() => undefined)
      await this.rpc().call('aria2.removeDownloadResult', this.gid).catch(() => undefined)
    }
    this.gid = null
    this.isMetadata = false
    await this.aria.stop()
    this.progress = null
    this.error = null
    this.userPaused = false
    this.diskChecked = false
    this.eta.reset()
    this.persist({ download: 'complete', repairFiles: null })
    this.cancelling = false
    void this.runPostInstall()
  }

  async setSpeedLimit(kib: number): Promise<void> {
    const v = Math.max(0, Math.min(1_000_000, Math.round(kib)))
    this.persist({ speedLimitKiB: v })
    if (this.aria.running) {
      await this.rpc().call('aria2.changeGlobalOption', { 'max-overall-download-limit': v > 0 ? `${v}K` : '0' })
    }
    this.emitState()
  }

  play(): void {
    if (this.phase !== 'ready') throw new Error(t().download.notReady)
    if (!this.config.executable) throw new Error(t().download.exeNotConfigured)
    const exe = resolve(this.gameDir, this.config.executable)
    if (!exe.startsWith(resolve(this.gameDir) + sep)) throw new Error(t().download.exeInvalidPath)
    if (!existsSync(exe)) throw new Error(t().download.exeNotFound(exe))
    const child = spawn(exe, this.config.launchArgs, { cwd: dirname(exe), detached: true, stdio: 'ignore' })
    child.unref()
  }

  // ---------- internos ----------

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn)
    this.queue = run.catch(() => undefined)
    return run
  }

  private rpc(): Aria2Rpc {
    const r = this.aria.rpc
    if (!r) throw new Error(t().download.aria2NotRunning)
    return r
  }

  private async ensureAria(): Promise<Aria2Rpc> {
    if (this.aria.running && this.aria.rpc) return this.aria.rpc
    const rpc = await this.aria.start({
      speedLimitKiB: this.persisted.speedLimitKiB,
      logFile: join(app.getPath('logs'), 'aria2.log'),
      dhtFile: join(app.getPath('userData'), 'dht.dat')
    })
    // notificações do aria2 antecipam o próximo tick (pausa, fim, erro aparecem na hora)
    rpc.onNotification((_event, gid) => {
      if (gid === this.gid && this.pollTimer) this.scheduleTick(0)
    })
    return rpc
  }

  /** Adiciona o download: usa o .torrent salvo (pula metadados) ou o magnet. */
  private async addFromDisk(paused: boolean): Promise<void> {
    const dir = this.installDir
    await mkdir(dir, { recursive: true })
    this.error = null
    this.diskChecked = false
    this.userPaused = paused
    this.eta.reset()
    const rpc = await this.ensureAria()
    const options: Record<string, string> = { dir, pause: paused ? 'true' : 'false' }

    const torrentFile = this.torrentPath
    const repair = this.persisted.repairFiles
    if (repair) {
      if (!torrentFile || !existsSync(torrentFile)) throw new Error(t().download.repairUnavailable)
      // reparo: o aria2 confere os pedaços que já estão no disco e baixa só os que falham, só destes arquivos
      options['check-integrity'] = 'true'
      options['select-file'] = repair.join(',')
    }
    if (torrentFile && existsSync(torrentFile)) {
      const b64 = (await readFile(torrentFile)).toString('base64')
      this.gid = await rpc.call<string>('aria2.addTorrent', b64, [], options)
      this.isMetadata = false
    } else {
      this.gid = await rpc.call<string>('aria2.addUri', [this.magnet], options)
      this.isMetadata = true
    }
    this.persist({ download: paused ? 'paused' : 'downloading' })
    this.setPhase(paused ? 'paused' : this.isMetadata ? 'resolving' : 'downloading')
    // um tick mesmo pausado, para mostrar quanto já foi baixado
    await this.tick()
    if (!paused) this.startPolling()
  }

  private startPolling(): void {
    if (this.pollTimer) return
    this.scheduleTick(POLL_MS)
  }

  private scheduleTick(ms: number): void {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = setTimeout(async () => {
      this.pollTimer = null
      await this.tick()
      if (this.phase === 'downloading' || this.phase === 'resolving') this.scheduleTick(POLL_MS)
    }, ms)
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = null
  }

  private async tick(): Promise<void> {
    if (!this.gid || this.polling || this.cancelling) return
    this.polling = true
    try {
      const s = await this.rpc().call<Aria2Status>('aria2.tellStatus', this.gid, STATUS_KEYS)
      if (s.infoHash && s.infoHash !== this.persisted.infoHash) this.persist({ infoHash: s.infoHash })
      const m = mapStatus(s, this.isMetadata)

      switch (m.kind) {
        case 'followed':
          this.gid = m.nextGid
          this.isMetadata = false
          this.polling = false
          await this.tick()
          return
        case 'resolving':
          if (!this.userPaused) this.setPhase('resolving')
          return
        case 'downloading': {
          if (m.total > 0 && !this.diskChecked) {
            this.diskChecked = true
            const ok = await this.checkDisk(m.total - m.completed)
            if (!ok) return
          }
          const speed = this.eta.push(m.speed)
          // salva o progresso a cada ~10 s (e sempre na pausa) para mostrar ao reabrir
          if (++this.ticksSinceSave >= 10) {
            this.ticksSinceSave = 0
            this.persist({ lastProgress: { completed: m.completed, total: m.total } })
          }
          this.progress = {
            fraction: m.total > 0 ? m.completed / m.total : 0,
            completedBytes: m.completed,
            totalBytes: m.total,
            speed,
            eta: this.eta.eta(m.total - m.completed),
            peers: m.peers,
            seeders: m.seeders
          }
          this.hooks.onProgress(this.progress)
          if (!this.userPaused) this.setPhase('downloading')
          return
        }
        case 'paused': {
          // pausado logo ao abrir, o aria2 ainda não leu o .aria2 e devolve 0: usa o último salvo
          const last = this.persisted.lastProgress
          const completed = m.completed > 0 || !last ? m.completed : last.completed
          const total = m.total > 0 ? m.total : (last?.total ?? 0)
          if (m.completed > 0) this.persist({ lastProgress: { completed, total } })
          this.progress = {
            fraction: total > 0 ? completed / total : 0,
            completedBytes: completed,
            totalBytes: total,
            speed: 0,
            eta: null,
            peers: 0,
            seeders: 0
          }
          this.hooks.onProgress(this.progress)
          this.setPhase('paused')
          return
        }
        case 'complete':
          await this.onComplete()
          return
        case 'error': {
          this.stopPolling()
          // regenera no idioma atual; o texto do aria2 (errorMessage) passa como veio
          const meta = this.isMetadata
          this.error = () => {
            const r = mapStatus(s, meta)
            return r.kind === 'error' ? r.message : m.message
          }
          this.persist({ download: 'paused' })
          this.setPhase('error')
          return
        }
        case 'removed':
          if (!this.cancelling) {
            this.stopPolling()
            this.setPhase('idle')
          }
          return
      }
    } catch (err) {
      // aria2 caiu ou não respondeu: vira erro recuperável (retomar re-adiciona do disco)
      if (!this.aria.running) {
        this.stopPolling()
        const msg = (err as Error).message
        this.error = () => t().download.engineStopped(msg)
        this.setPhase('error')
      }
    } finally {
      this.polling = false
    }
  }

  private async checkDisk(left: number): Promise<boolean> {
    try {
      // o aria2 reserva o arquivo inteiro de uma vez (falloc): ao retomar, o que falta baixar já está
      // no disco e não sai do espaço livre de novo. Conta só o que os arquivos ainda vão crescer.
      let needed = left
      if (this.gid) {
        const files = await this.rpc()
          .call<Aria2File[]>('aria2.getFiles', this.gid)
          .catch(() => null)
        if (files?.length) needed = stillToAllocate(files, fileSize)
      }
      const st = await statfs(this.installDir)
      const free = Number(st.bavail) * Number(st.bsize)
      // margem de 2% para arquivos temporários do aria2
      if (free < needed * 1.02) {
        if (this.gid) await this.rpc().call('aria2.forcePause', this.gid).catch(() => undefined)
        this.stopPolling()
        this.error = () => t().download.notEnoughSpaceRunning(formatBytes(needed), formatBytes(free))
        this.persist({ download: 'paused' })
        this.setPhase('error')
        return false
      }
    } catch {
      // sem statfs (rede, permissão): segue e deixa o aria2 avisar
    }
    return true
  }

  private async onComplete(): Promise<void> {
    this.stopPolling()
    // sem seed: tira do aria2 na hora (remove não apaga arquivos)
    if (this.gid) {
      await this.rpc().call('aria2.forceRemove', this.gid).catch(() => undefined)
      await this.rpc().call('aria2.removeDownloadResult', this.gid).catch(() => undefined)
    }
    this.gid = null
    if (this.progress) this.progress = { ...this.progress, fraction: 1, completedBytes: this.progress.totalBytes, speed: 0, eta: 0 }
    if (this.progress) this.hooks.onProgress(this.progress)
    this.persist({ download: 'complete', repairFiles: null })
    await this.aria.stop()
    await this.detectGameDir(false)
    await this.runPostInstall()
  }

  /**
   * Lê do .torrent se o aria2 baixou o jogo numa pasta própria (<escolhida>\<nome>) e grava como pasta do jogo.
   * `migrate`: instalação de uma versão que ainda usava a pasta escolhida como {game}. Se o executável não está
   * na pasta do torrent, os passos rodaram fora dela (extras soltos ao lado): roda todos de novo, já no lugar certo.
   */
  private async detectGameDir(migrate: boolean): Promise<void> {
    let sub = ''
    const file = this.torrentPath
    if (file && existsSync(file)) {
      try {
        sub = parseTorrent(await readFile(file)).rootFolder ?? ''
      } catch {
        // .torrent ilegível: fica a pasta escolhida, como antes
      }
    }
    // só vale se a pasta existe mesmo (o aria2 criou); senão o jogo está solto na escolhida
    if (sub && !existsSync(join(this.installDir, sub))) sub = ''
    const before = this.gameDir
    this.persist({ gameSubdir: sub })
    if (migrate && sub && this.gameDir !== before && !existsSync(join(this.gameDir, this.config.executable))) {
      this.persist({ stepsDone: [] })
    }
  }

  private runPostInstall(): Promise<void> {
    const abort = new AbortController()
    this.postAbort = abort
    const run = this.runPipelineSteps(abort.signal).finally(() => {
      if (this.postAbort === abort) this.postAbort = null
    })
    this.postRun = run
    return run
  }

  private async runPipelineSteps(signal: AbortSignal): Promise<void> {
    this.setPhase('postInstall')
    if (!planAvailable()) return this.waitForPlan()
    this.planWaiting = false
    try {
      await runPipeline(
        loadSteps(),
        { installDir: this.gameDir, gameName: this.config.name, signal },
        new Set(this.persisted.stepsDone),
        (steps) => {
          this.steps = steps
          this.emitState()
        },
        (id) => this.persist({ stepsDone: [...this.persisted.stepsDone, id] })
      )
      this.error = null
      this.setPhase('ready')
    } catch (err) {
      if (signal.aborted) return // cancelado pelo jogador: cancelPostInstall cuida do estado
      // erro do pipeline: o texto já vem pronto (idioma do momento em que foi lançado)
      const msg = (err as Error).message
      this.error = () => msg
      this.setPhase('error')
    }
  }

  /** Sem plano para os passos: joga o que já está no disco, se der, e avisa; senão, erro com "tentar de novo". */
  private waitForPlan(): void {
    this.planWaiting = true
    if (existsSync(join(this.gameDir, this.config.executable))) {
      this.error = null
      this.setPhase('ready')
    } else {
      const msg = planProblem() ?? t().download.planMissing(planFile())
      this.error = () => msg
      this.setPhase('error')
    }
  }

  private async retry(): Promise<void> {
    this.error = null
    if (this.persisted.download === 'complete') {
      return this.runPostInstall()
    }
    if (this.aria.running && this.gid) {
      // erro do aria2 (ex.: disco cheio) mantém o GID: tira e re-adiciona do disco
      await this.rpc().call('aria2.forceRemove', this.gid).catch(() => undefined)
      await this.rpc().call('aria2.removeDownloadResult', this.gid).catch(() => undefined)
      this.gid = null
    }
    await this.addFromDisk(false)
  }

  private persist(patch: Partial<PersistedState>): void {
    this.persisted = { ...this.persisted, ...patch }
    saveState(this.persisted)
  }

  private setPhase(phase: Phase): void {
    if (this.phase === phase) return
    this.phase = phase
    this.emitState()
  }

  private emitState(): void {
    this.hooks.onState(this.getState())
  }
}
