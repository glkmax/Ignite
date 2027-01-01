/**
 * Providers (ports): cada um é um repositório do GitHub. Instalar = baixar o arquivo de uma release,
 * extrair em <pasta dos ports>/<id> e rodar o setup (se houver). Nunca atualiza sozinho: só avisa
 * que há versão nova; o jogador decide. Jogar = rodar a ação "play" do provider escolhido.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { app } from 'electron'
import type {
  GraphicsApplyResult,
  GraphicsOption,
  GraphicsOverview,
  GraphicsProfileInfo,
  OptiScalerInfo,
  ProviderInfo,
  ProvidersState,
  ProviderTask,
  ReleaseNote,
  SaveCopy,
  SaveFrom,
  SaveReason,
  SavesOverview,
  SaveSource
} from '../../shared/ipc'
import { expandAction, expandTokens, parseProvidersConfig, parseRepo, type ProviderAction, type ProviderConfig, type RepoRef, type RepoSource, type TokenContext } from './config'
import { displayPath, replaceDir, SaveStore, summarize } from './saves'
import { detectPorts } from './detect'
import { extractArchive, extractInto, listFiles } from './extract'
import {
  applyOpti,
  OPTISCALER_ASSET,
  OPTISCALER_INI,
  OPTISCALER_PROXY,
  OPTISCALER_REPO,
  optiConflicts,
  planOpti,
  readOptiManifest,
  removeOpti,
  writeOptiManifest
} from './optiscaler'
import { identifyRelease, LocalFiles } from './identify'
import { downloadAsset, fetchPortIcon, fetchRange, fetchReleases, fetchSmallText, RateLimitError } from './github'
import { sha256File } from './checksum'
import type { GpuVendor } from './gpu'
import { checksumAssets, checksumFor, hasUpdate, latestRelease, pickAsset, type ReleaseInfo } from './releases'
import { activityFor, comparableFps, type ActivityData } from '../portwatch/activity'
import { byRanking } from '../portwatch/order'
import { bestBy, fpsPageUrl, gpuLabel, recommend, recommendByFps, statsFor, type PcSpecs, type PortwatchData } from '../portwatch/portwatch'
import { runAndWait, runDetached } from './runner'
import { setIniKeys, setTextFile } from './ini'
import { addonEnv, forceAddonsInPort, keepAddonsOn } from './addons'
import {
  CLANCY_FOLDED_KEYS,
  ClancyChoiceError,
  type ClancyHardware,
  clancyLauncherOptions,
  joinFrameGeneration,
  rtxSeries,
  setClancyLauncherOption,
  splitFrameGeneration
} from './clancy'
import { electronMonitorSize } from './monitor'
import { accepted, CLANCY_CATALOG, type CatalogOption, plan, readGraphics, snapshot, SPARSE_CATALOGS, writeGraphics } from './graphics'
import { appendFile } from 'node:fs/promises'
import { removeTree } from './remove-tree'
import { PortIcons } from './icons'
import { freeSpace } from '../disk'
import { launcherDir } from '../data-dir'
import { formatBytes } from '../../shared/format'
import { t } from '../../shared/i18n'

interface InstalledInfo {
  tag: string
  name: string
  publishedAt: string
  prerelease: boolean
  /** folder inside the ports folder, when it isn't the port's id (a port found under another name) */
  dir?: string
}

interface Persisted {
  portsDir: string | null
  showPrerelease: boolean
  selected: string | null
  /** port to install once the game is ready */
  queued?: string | null
  installed: Record<string, InstalledInfo>
  /** aplica o perfil de gráficos global em todo port antes de jogar */
  graphicsAuto: boolean
}

/** Perfil de gráficos global: as opções de um port, guardadas no launcher (graphics-profile.json). */
interface GraphicsProfile {
  fromId: string
  fromName: string
  savedAt: number
  /** chave do settings.ini → valor ("default" = o do port) */
  values: Record<string, string>
  /** chave → nome da opção no port de origem (para dizer o que ficou de fora num port que não a tem) */
  labels: Record<string, string>
}

interface ReleaseCache {
  etag: string | null
  releases: ReleaseInfo[]
  /** quando foi consultado (ms) */
  fetchedAt?: number
}

/** Record of the installed ports, kept inside the ports folder so it survives moving or replacing the launcher. */
const PORTS_INDEX = '.ignite-ports.json'

/** Consultas ao GitHub em paralelo, no máximo. */
const FETCH_PARALLEL = 4
/** Escolher um provider só reconsulta o repositório se a última consulta tem mais que isso. */
const STALE_ON_SELECT_MS = 30 * 60 * 1000
/** Installing asks again for a release list older than this. */
const STALE_ON_INSTALL_MS = 60 * 1000

export interface ProviderHooks {
  gameDir(): string
  gameExe(): string
  gameReady(): boolean
  /** Play forces the Ultimate Edition and the Vice City Pack on (Settings) */
  forceAddons?(): boolean
  onChange(): void
}

/** opções de frame generation do port (o Clancy junta as duas em frame_generation, ex.: "dlss 3x") */
const FRAME_GEN_KEYS = ['frame_generation', 'frame_generator'] as const

/** Repositório do OptiScaler: consultado como os dos ports (mesmo cache, ETag e limite do GitHub). */
const OPTI: RepoRef = { key: OPTISCALER_REPO, source: parseRepo(OPTISCALER_REPO)!.source }

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
/** How long after Play the add-ons are put back into a port's settings that its launcher saved without them. */
const ADDON_GUARD_MS = 10 * 60 * 1000
/**
 * Com a tela de ports à vista, verifica a cada 5 min. Barato: só os instalados e o escolhido, e com ETag
 * a resposta "nada mudou" (304) não gasta o limite do GitHub. Em dev, os testes encurtam o intervalo.
 */
function pollMs(): number {
  const dev = !app.isPackaged ? Number(process.env.LAUNCHER_PROVIDERS_POLL_MS) : NaN
  return dev > 0 ? dev : 5 * 60 * 1000
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return { ...fallback, ...(JSON.parse(readFileSync(file, 'utf8')) as Partial<T>) }
  } catch {
    return fallback
  }
}

/** Entries of a ports index file that are well formed; {} when the file is missing or broken. */
function readPortsIndex(dir: string): Record<string, InstalledInfo> {
  const raw = readJson<Record<string, Partial<InstalledInfo> | null>>(join(dir, PORTS_INDEX), {})
  const out: Record<string, InstalledInfo> = {}
  for (const [id, v] of Object.entries(raw)) {
    if (!v || typeof v.tag !== 'string' || !v.tag || typeof v.publishedAt !== 'string') continue
    out[id] = { tag: v.tag, name: typeof v.name === 'string' ? v.name : v.tag, publishedAt: v.publishedAt, prerelease: v.prerelease === true, ...(typeof v.dir === 'string' ? { dir: v.dir } : {}) }
  }
  return out
}

function writeJson(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2))
  renameSync(`${file}.tmp`, file)
}

/** Nome do lugar das releases para a tela: "GitHub" ou o servidor. */
function siteOf(source: RepoSource): string {
  return source.kind === 'github' ? 'GitHub' : new URL(source.origin).host
}

function isInside(child: string, parent: string): boolean {
  return resolve(child).toLowerCase().startsWith(resolve(parent).toLowerCase() + sep)
}

export class ProviderManager {
  private configs: ProviderConfig[] = []
  /** marca da placa de vídeo; null = não sei (mostra todos) */
  private gpu: GpuVendor | null = null
  /** stops putting the add-ons back into the port's settings after the last Play */
  private stopAddonGuard: (() => void) | null = null
  /** dados do PortWatch (null = ainda não chegaram) e as peças deste PC */
  private portwatch: PortwatchData | null = null
  private activity: ActivityData | null = null
  private pc: PcSpecs = { gpu: null, cpu: null, ram: null }
  private configError: string | null = null
  private persisted: Persisted
  private cache: Record<string, ReleaseCache>
  private readonly tasks = new Map<string, ProviderTask>()
  private readonly aborts = new Map<string, AbortController>()
  private readonly errors = new Map<string, string>()
  private readonly releaseErrors = new Map<string, string>()
  private checking = false
  /** repositórios sendo consultados agora */
  private readonly fetching = new Set<string>()
  private selectTimer: NodeJS.Timeout | null = null
  private watcher: FSWatcher | null = null
  private changeTimer: NodeJS.Timeout | null = null
  private lastEmit = 0
  /** a tela de ports está à vista (o renderer avisa); só então há verificação automática frequente */
  private screenOn = false
  /** janela à vista (não minimizada nem escondida): jogando, a janela fica minimizada */
  private windowShown = true
  private get watching(): boolean {
    return this.screenOn && this.windowShown
  }
  private pollTimer: NodeJS.Timeout | null = null
  private lastCheckAt: number | null = null
  /** limite do GitHub estourado: sem verificação automática até essa hora (ms) */
  private pausedUntil = 0

  /** cópias de saves: fora da pasta dos ports, sobrevivem a remover e trocar de versão */
  readonly saves: SaveStore
  private graphicsProfile: GraphicsProfile | null
  private readonly icons: PortIcons

  constructor(private readonly hooks: ProviderHooks) {
    this.saves = new SaveStore(join(app.getPath('userData'), 'saves'))
    this.persisted = readJson<Persisted>(this.stateFile, { portsDir: null, showPrerelease: false, selected: null, installed: {}, graphicsAuto: false })
    this.graphicsProfile = readProfile(this.profileFile)
    this.icons = new PortIcons(join(app.getPath('userData'), 'port-icons'), fetchPortIcon, () => this.emit(true))
    this.cache = readJson<Record<string, ReleaseCache>>(this.cacheFile, {})
    // cache de antes do changelog: sem `notes`. Sem o ETag, a próxima consulta baixa de novo (com o texto).
    for (const c of Object.values(this.cache)) {
      if (c.releases.some((r) => typeof r.notes !== 'string')) c.etag = null
    }
  }

  // ---------- caminhos ----------

  private get stateFile(): string {
    return join(app.getPath('userData'), 'providers-state.json')
  }
  private get profileFile(): string {
    return join(app.getPath('userData'), 'graphics-profile.json')
  }
  private get cacheFile(): string {
    return join(app.getPath('userData'), 'providers-releases.json')
  }
  /** providers.json: em produção fica em resources/providers (editável depois de instalado). */
  get configFile(): string {
    if (!app.isPackaged && process.env.LAUNCHER_PROVIDERS_FILE) return process.env.LAUNCHER_PROVIDERS_FILE
    return app.isPackaged
      ? join(process.resourcesPath, 'providers', 'providers.json')
      : join(app.getAppPath(), 'resources', 'providers', 'providers.json')
  }
  /** Padrão: pasta "ports" ao lado do launcher. */
  get defaultPortsDir(): string {
    return join(launcherDir(), 'ports')
  }
  /** Em dev, os testes fixam a pasta (sem diálogo). */
  get presetPortsDir(): string | null {
    return !app.isPackaged && process.env.LAUNCHER_PORTS_DIR ? process.env.LAUNCHER_PORTS_DIR : null
  }
  get portsDir(): string {
    return this.presetPortsDir ?? this.persisted.portsDir ?? this.defaultPortsDir
  }
  get needsPortsDir(): boolean {
    return !this.presetPortsDir && this.persisted.portsDir === null
  }
  private portDir(id: string): string {
    return join(this.portsDir, this.persisted.installed[id]?.dir ?? id)
  }
  get hasProviders(): boolean {
    return this.configs.length > 0
  }

  // ---------- ciclo de vida ----------

  async init(): Promise<void> {
    await this.loadConfig()
    // installs made before the index existed get one now
    this.writePortsIndex()
    try {
      // editar o providers.json com o launcher aberto já vale
      this.watcher = watch(dirname(this.configFile), (_e, name) => {
        if (name && name.toString().toLowerCase() === 'providers.json') this.debounce(() => void this.loadConfig().then(() => this.checkUpdates()))
      })
    } catch {
      // pasta inexistente: sem recarga automática
    }
    void this.checkUpdates()
    setInterval(() => void this.checkUpdates(), CHECK_EVERY_MS).unref()
  }

  /** Relê o providers.json: textos com versão por idioma (name, description, label) seguem o idioma novo. */
  async reloadConfig(): Promise<void> {
    await this.loadConfig()
  }

  /** A tela de ports apareceu (true) ou saiu (false). */
  watch(on: boolean): void {
    this.screenOn = on
    this.updateWatch()
  }

  /** A janela foi minimizada/escondida (false) ou voltou (true). */
  setWindowShown(shown: boolean): void {
    this.windowShown = shown
    this.updateWatch()
  }

  private updateWatch(): void {
    if (!this.watching) {
      if (this.pollTimer) clearTimeout(this.pollTimer)
      this.pollTimer = null
      return
    }
    // voltou depois de muito tempo (ex.: jogou e restaurou a janela): verifica já
    this.schedulePoll(Math.max(0, (this.lastCheckAt ?? 0) + pollMs() - Date.now()))
  }

  private schedulePoll(delay: number): void {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.pollTimer = null
    if (!this.watching) return
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null
      const wait = this.pausedUntil - Date.now()
      if (wait > 0) return this.schedulePoll(wait + 1000)
      void this.checkUpdates().finally(() => this.schedulePoll(pollMs()))
    }, delay)
    this.pollTimer.unref()
  }

  dispose(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer)
    this.watcher?.close()
    for (const a of this.aborts.values()) a.abort()
  }

  private debounce(fn: () => void): void {
    if (this.changeTimer) clearTimeout(this.changeTimer)
    this.changeTimer = setTimeout(fn, 300)
  }

  private async loadConfig(): Promise<void> {
    try {
      this.configs = existsSync(this.configFile) ? parseProvidersConfig(await readFile(this.configFile, 'utf8')) : []
      this.configError = null
      void this.icons.refresh(this.configs)
    } catch (err) {
      this.configs = []
      this.configError = (err as Error).message
    }
    this.emit(true)
  }

  // ---------- estado ----------

  private installedOf(id: string): InstalledInfo | null {
    const info = this.persisted.installed[id]
    // pasta apagada por fora: deixa de contar como instalado
    return info && existsSync(this.portDir(id)) ? info : null
  }

  /** Um passo de setup/beforePlay: grava o .ini/.json/texto ou executa o arquivo e devolve o código de saída. */
  private async runStep(action: ProviderAction, env: Record<string, string>, id: string, what: string): Promise<number> {
    if (!action.ini) return runAndWait(action, env, this.logFile(id), what)
    const { file, set, format, content, unless } = action.ini
    if (unless && existsSync(unless)) return 0
    if (format === 'text') await setTextFile(file, content ?? '')
    else await setIniKeys(file, set, format)
    const keys = format === 'text' ? JSON.stringify(content ?? '') : Object.entries(set).map(([k, v]) => `${k} = ${v}`).join(', ')
    await appendFile(this.logFile(id), `[${new Date().toISOString()}] ${what}: ${file} ← ${keys}\n`).catch(() => undefined)
    return 0
  }

  /** passo só para uma marca de placa: roda só se a placa detectada for essa (PC só com Intel não roda) */
  private gpuMatches(want: 'nvidia' | 'amd' | null): boolean {
    return !want || this.gpu === want
  }

  setGpu(gpu: GpuVendor | null): void {
    this.gpu = gpu
    // the GPU settles which variant a folder is (Larp NVIDIA or AMD)
    this.adoptPorts()
    this.emit(true)
  }

  /** data null = mantém os dados de antes (só as peças do PC mudaram) */
  setPortwatch(data: PortwatchData | null, pc: PcSpecs): void {
    if (data) this.portwatch = data
    this.pc = pc
    this.emit(true)
  }

  /** Dados do actiVIty (activity.wtf): a reserva para os ports que o PortWatch não acompanha. */
  setActivity(data: ActivityData): void {
    this.activity = data
    this.emit(true)
  }

  /** Providers para a placa deste PC. Um que já está instalado continua aparecendo. */
  private get visible(): ProviderConfig[] {
    return this.configs.filter((c) => !c.gpu || !this.gpu || c.gpu === this.gpu || this.installedOf(c.id))
  }

  private get selectedId(): string | null {
    const ids = this.visible.map((c) => c.id)
    if (this.persisted.selected && ids.includes(this.persisted.selected)) return this.persisted.selected
    return this.visible.find((c) => this.installedOf(c.id))?.id ?? ids[0] ?? null
  }

  getState(): ProvidersState {
    const show = this.persisted.showPrerelease
    const list: ProviderInfo[] = this.visible.map((c) => {
      const releases = this.usableReleases(c)
      const latest = latestRelease(releases, show)
      const installed = this.installedOf(c.id)
      return {
        id: c.id,
        name: c.name,
        description: c.description,
        repo: this.active(c).key,
        site: siteOf(this.active(c).source),
        fallbackFrom: this.active(c) !== c.sources[0] ? siteOf(c.source) : null,
        installed,
        versions: releases.map((r) => ({
          tag: r.tag,
          name: r.name,
          publishedAt: r.publishedAt,
          prerelease: r.prerelease,
          size: this.assetFor(c, r, installed)?.size ?? null
        })),
        hasSaves: c.saves !== null,
        hasGraphics: c.graphics !== null,
        devPick: c.devPick,
        iconKey: this.icons.key(c),
        playOptions: c.play.map((a, i) => a.label || (c.play.length > 1 ? t().portsMain.playOption(i + 1) : t().portsMain.play)),
        latestTag: latest?.tag ?? null,
        updateAvailable: hasUpdate(installed, latest),
        task: this.tasks.get(c.id) ?? null,
        error: this.errors.get(c.id) ?? null,
        releasesError: releases.length ? null : (c.sources.map((s) => this.releaseErrors.get(s.key)).find(Boolean) ?? null),
        fetching: c.sources.some((s) => this.fetching.has(s.key)),
        checkedAt: this.cache[this.active(c).key]?.fetchedAt ?? null,
        portwatch: null,
        activity: null,
        optiscaler: this.optiInfo(c, installed !== null)
      }
    })
    // PortWatch: % na corrida e FPS com a placa deste PC; actiVIty: posição, nota e FPS estimado com as peças
    // deste PC. O recomendado sai do FPS do PortWatch com a placa deste PC; sem isso em nenhum port, do FPS
    // estimado pelo actiVIty; sem os dois, do mais à frente na corrida do PortWatch.
    const pw = this.portwatch
    const act = this.activity
    const repos = (c: ProviderConfig): string[] => c.sources.map((s) => s.key)
    const stats = this.visible.map((c) => ({ id: c.id, stats: pw ? statsFor(pw, repos(c), this.pc, c.portwatch) : null }))
    const acts = this.visible.map((c) => ({ id: c.id, stats: act ? activityFor(act, repos(c), this.pc, c.activity) : null }))
    const byFps = recommendByFps(stats)
    const byActivity = byFps ? null : bestBy(acts, (a) => (a.estimate ? comparableFps(a.estimate) : null))
    const byRace = byFps || byActivity ? null : recommend(stats)
    for (const [i, p] of list.entries()) {
      const s = stats[i].stats
      const a = acts[i].stats
      p.portwatch = s ? { ...s, recommended: p.id === (byFps ?? byRace) } : null
      p.activity = a ? { ...a, recommended: p.id === byActivity } : null
    }
    const actGpu = acts.map((a) => a.stats?.estimate?.gpu).find(Boolean) ?? null
    return {
      list: byRanking(list),
      selected: this.selectedId,
      queued: this.persisted.queued ?? null,
      showPrerelease: show,
      portsDir: this.portsDir,
      portsDirChosen: !this.needsPortsDir,
      checking: this.checking,
      lastCheckAt: this.lastCheckAt,
      autoCheckMs: pollMs(),
      configError: this.configError,
      pcGpu: (pw ? gpuLabel(pw.samples.gpus, this.pc.gpu) : null) ?? actGpu,
      portwatchUrl: pw ? fpsPageUrl(pw, this.pc) : null,
      graphicsProfile: profileInfo(this.graphicsProfile),
      graphicsAuto: this.persisted.graphicsAuto === true
    }
  }

  /** Progresso de download chega muito rápido: emite no máximo a cada 200 ms. */
  private emit(force = false): void {
    const now = Date.now()
    if (!force && now - this.lastEmit < 200) return
    this.lastEmit = now
    this.hooks.onChange()
  }

  private save(patch: Partial<Persisted>): void {
    this.persisted = { ...this.persisted, ...patch }
    writeJson(this.stateFile, this.persisted)
    if (patch.installed) this.writePortsIndex()
  }

  /** Mirrors the installed ports into the ports folder. Never creates the folder. */
  private writePortsIndex(): void {
    const dir = this.portsDir
    const installed = Object.fromEntries(Object.entries(this.persisted.installed).filter(([id]) => this.installedOf(id)))
    const file = join(dir, PORTS_INDEX)
    if (!existsSync(dir) || (Object.keys(installed).length === 0 && !existsSync(file))) return
    try {
      writeJson(file, installed)
    } catch {
      // read-only folder: the launcher's own state still has the record
    }
  }

  /**
   * Takes in ports that are in the current ports folder but not on record (record lost, or a folder copied in
   * by hand). Recorded ports stay as they are; one being installed or removed right now is left alone.
   */
  private adoptPorts(): void {
    const missing = Object.entries(this.findPorts(this.portsDir)).filter(([id]) => !this.installedOf(id) && !this.tasks.has(id))
    if (missing.length === 0) return
    this.save({ installed: { ...this.persisted.installed, ...Object.fromEntries(missing) } })
    this.emit(true)
  }

  /**
   * Ports already present in a folder. The version comes from the folder's index, then from the launcher's
   * own record, if they are about that same folder; otherwise it is unknown (any release is an update).
   */
  private findPorts(root: string): Record<string, InstalledInfo> {
    const index = readPortsIndex(root)
    const unknown = t().portsMain.unknownVersion
    const found: Record<string, InstalledInfo> = {}
    for (const [id, at] of Object.entries(detectPorts(root, this.configs, this.gpu))) {
      const same = (r: InstalledInfo | undefined): boolean => !!r && (r.dir ?? id).toLowerCase() === at.toLowerCase()
      const known = [index[id], this.persisted.installed[id]].find(same)
      const info = known ?? { tag: unknown, name: unknown, publishedAt: '', prerelease: false }
      found[id] = { tag: info.tag, name: info.name, publishedAt: info.publishedAt, prerelease: info.prerelease, ...(at.toLowerCase() === id.toLowerCase() ? {} : { dir: at }) }
    }
    return found
  }

  private config(id: string): ProviderConfig {
    const c = this.configs.find((x) => x.id === id)
    if (!c) throw new Error(t().portsMain.unknownProvider)
    return c
  }

  // ---------- ações ----------

  select(id: string): void {
    const c = this.config(id)
    this.save({ selected: id })
    this.errors.delete(id)
    this.emit(true)
    // com muitos providers, só os instalados são consultados sozinhos; o escolhido é consultado na hora.
    // Espera um pouco: descer a lista com a seta não dispara uma consulta por linha.
    if (this.selectTimer) clearTimeout(this.selectTimer)
    this.selectTimer = setTimeout(() => {
      this.selectTimer = null
      if (this.persisted.selected !== id) return
      const fetchedAt = this.cache[this.active(c).key]?.fetchedAt ?? 0
      if (Date.now() - fetchedAt > STALE_ON_SELECT_MS) void this.refresh([c])
    }, 400)
  }

  /** Picks the port to install once the game is ready; null drops the pick. */
  queue(id: string | null): void {
    if (id !== null) this.config(id)
    this.save({ queued: id })
    this.emit(true)
  }

  /** Game ready: installs the picked port, once. Does nothing while the game or the port list isn't there yet. */
  async installQueued(): Promise<void> {
    const id = this.persisted.queued
    if (!id || !this.hooks.gameReady() || this.configs.length === 0) return
    this.save({ queued: null })
    if (!this.configs.some((c) => c.id === id)) return
    this.select(id)
    if (this.installedOf(id)) return
    try {
      await this.install(id, null)
    } catch (err) {
      // nobody clicked, so there is no answer to show: the reason goes to the port's page
      if (!this.errors.has(id)) this.errors.set(id, (err as Error).message)
      this.emit(true)
    }
  }

  /** Changelog das versões que dá para instalar (mais nova primeiro). */
  async notes(id: string): Promise<ReleaseNote[]> {
    const c = this.config(id)
    if (!this.cache[this.active(c).key]) await this.refresh([c])
    return this.usableReleases(c).map((r) => ({ tag: r.tag, name: r.name, publishedAt: r.publishedAt, prerelease: r.prerelease, notes: r.notes ?? '' }))
  }

  /** Página da release, ou do repositório quando tag = null, no servidor do port. */
  pageUrl(id: string, tag: string | null): string {
    const c = this.config(id)
    const a = this.active(c)
    if (tag === null) return a.source.web
    const r = (this.cache[a.key]?.releases ?? []).find((x) => x.tag === tag)
    return r?.url ?? `${a.source.web}/releases/tag/${encodeURIComponent(tag)}`
  }

  /** Servidor do port (https://...): só links dele abrem pelo botão da ficha. */
  originOf(id: string): string {
    return this.active(this.config(id)).source.origin
  }

  setPrerelease(show: boolean): void {
    this.save({ showPrerelease: show })
    this.emit(true)
  }

  setPortsDir(dir: string): string {
    if (Object.keys(this.persisted.installed).some((id) => this.installedOf(id))) {
      throw new Error(t().portsMain.removeInstalledFirst)
    }
    const target = resolve(dir)
    if (resolve(target) === resolve(dirname(target))) throw new Error(t().portsMain.pickNotRoot)
    // dentro da pasta do jogo, os ports se misturariam aos arquivos dele (e uma reinstalação apagaria os dois)
    const game = this.hooks.gameDir()
    if (game) {
      const g = resolve(game).toLowerCase()
      const low = target.toLowerCase()
      if (low === g || low.startsWith(g + sep)) throw new Error(t().portsMain.pickOutsideGame)
    }
    // the folder may already hold ports (launcher moved or reinstalled): take them in instead of starting empty
    const installed = this.findPorts(target)
    this.save({ portsDir: target, installed })
    this.emit(true)
    if (Object.keys(installed).length > 0) void this.checkUpdates()
    return target
  }

  /**
   * Procura atualizações. Sem login, o GitHub dá 60 consultas por hora (e a 304 do ETag não conta).
   * Com dezenas de providers, consultar todos estouraria: consulta os instalados (são os que podem ter
   * atualização) e o escolhido. Os outros são consultados quando o jogador os escolhe.
   */
  async checkUpdates(): Promise<void> {
    if (this.checking || this.configs.length === 0) return
    this.adoptPorts()
    this.checking = true
    this.emit(true)
    const sel = this.selectedId
    // o OptiScaler só é consultado se algum port instalado o oferece (para saber se há versão nova)
    const opti = this.configs.some((c) => c.optiscaler !== null && this.installedOf(c.id))
    await Promise.all([this.refresh(this.configs.filter((c) => this.installedOf(c.id) || c.id === sel)), opti ? this.fetchRepos([OPTI.key]) : null])
    this.checking = false
    this.lastCheckAt = Date.now()
    this.emit(true)
    void this.identifyUnknown()
  }

  /** port → the release list it was already compared with, without a match */
  private readonly unidentified = new Map<string, string>()
  private identifying = false

  /** Ports taken in from disk without a version: finds it by comparing their files with the releases. */
  private async identifyUnknown(): Promise<void> {
    if (this.identifying) return
    this.identifying = true
    try {
      for (const c of this.configs) {
        const isUnknown = (): boolean => this.installedOf(c.id)?.publishedAt === '' && !this.tasks.has(c.id)
        if (!isUnknown()) continue
        const dir = this.portDir(c.id)
        const { source } = this.active(c)
        const releases = this.usableReleases(c)
        const compared = `${dir}|${releases.map((r) => r.tag).join('|')}`
        if (releases.length === 0 || this.unidentified.get(c.id) === compared) continue
        try {
          const r = await identifyRelease(releases, c.asset, c.preserve, new LocalFiles(dir), (a, start, end) => fetchRange(a.url, source, start, end))
          // installed, removed or moved meanwhile
          if (!isUnknown() || this.portDir(c.id) !== dir) continue
          if (!r) {
            this.unidentified.set(c.id, compared)
            continue
          }
          this.save({
            installed: { ...this.persisted.installed, [c.id]: { ...this.persisted.installed[c.id], tag: r.tag, name: r.name, publishedAt: r.publishedAt, prerelease: r.prerelease } }
          })
          this.emit(true)
        } catch {
          // no connection: the next check tries again
        }
      }
    } finally {
      this.identifying = false
    }
  }

  /**
   * Consulta em cascata: primeiro o repositório principal de cada port; quem não carregou (erro) ou não
   * tem versão com arquivo do port passa para a reserva seguinte. Toda verificação recomeça do principal,
   * então quando ele volta, o port volta para ele sozinho.
   */
  private async refresh(list: ProviderConfig[]): Promise<void> {
    let pending = list
    for (let level = 0; pending.length > 0; level++) {
      await this.fetchRepos(pending.map((c) => c.sources[level]?.key).filter((k): k is string => !!k))
      pending = pending.filter((c) => c.sources[level + 1] && !this.okAt(c, c.sources[level]))
    }
  }

  /** O repositório carregou na última consulta e tem versão com arquivo deste port. */
  private okAt(c: ProviderConfig, s: RepoRef): boolean {
    return !this.releaseErrors.has(s.key) && this.usableFrom(c, s.key).length > 0
  }

  /** Repositório que vale agora: o primeiro que está ok; se nenhum, o primeiro com versões guardadas; senão o principal. */
  private active(c: ProviderConfig): RepoRef {
    return c.sources.find((s) => this.okAt(c, s)) ?? c.sources.find((s) => this.usableFrom(c, s.key).length > 0) ?? c.sources[0]
  }

  /** Consulta estes repositórios (sem repetir, no máximo FETCH_PARALLEL de cada vez) e grava o cache. */
  private async fetchRepos(list: string[]): Promise<void> {
    const queue = [...new Set(list)].filter((r) => !this.fetching.has(r))
    if (queue.length === 0) return
    for (const r of queue) this.fetching.add(r)
    this.emit(true)
    const worker = async (): Promise<void> => {
      for (let repo = queue.shift(); repo; repo = queue.shift()) {
        try {
          const source = repo === OPTI.key ? OPTI.source : this.configs.flatMap((c) => c.sources).find((s) => s.key === repo)?.source
          if (!source) continue
          const r = await fetchReleases(source, this.cache[repo]?.etag ?? null)
          const prev = this.cache[repo]
          this.cache[repo] = r.notModified && prev ? { ...prev, fetchedAt: Date.now() } : r.notModified ? { etag: null, releases: [], fetchedAt: Date.now() } : { etag: r.etag, releases: r.releases, fetchedAt: Date.now() }
          this.releaseErrors.delete(repo)
        } catch (err) {
          this.releaseErrors.set(repo, (err as Error).message)
          if (err instanceof RateLimitError) this.pausedUntil = Math.max(this.pausedUntil, err.retryAt)
        } finally {
          this.fetching.delete(repo)
          this.emit(true)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(FETCH_PARALLEL, queue.length) }, worker))
    try {
      writeJson(this.cacheFile, this.cache)
    } catch {
      // cache é só otimização
    }
  }

  private env(c: ProviderConfig, tag: string): { ctx: TokenContext; env: Record<string, string> } {
    const ctx: TokenContext = { game: this.hooks.gameDir(), exe: this.hooks.gameExe(), port: this.portDir(c.id), ports: this.portsDir, ...windowsFolders() }
    return {
      ctx,
      env: {
        LAUNCHER_GAME_DIR: ctx.game,
        LAUNCHER_GAME_EXE: ctx.exe,
        LAUNCHER_PORT_DIR: ctx.port,
        LAUNCHER_PORTS_DIR: ctx.ports,
        LAUNCHER_PORT_ID: c.id,
        LAUNCHER_PORT_VERSION: tag
      }
    }
  }

  /** Só as releases que têm arquivo para este provider (o repositório pode misturar NVIDIA, AMD, Linux...). */
  private usableReleases(c: ProviderConfig): ReleaseInfo[] {
    return this.usableFrom(c, this.active(c).key)
  }

  private usableFrom(c: ProviderConfig, key: string): ReleaseInfo[] {
    return (this.cache[key]?.releases ?? []).filter((r) => pickAsset(r, c.asset) || (c.updateAsset && pickAsset(r, c.updateAsset)))
  }

  /**
   * Subindo de versão → arquivo de atualização (se o provider tem e a release traz); senão o completo.
   * Voltar versão ou reinstalar usa sempre o completo: o de atualização só traz o que mudou desde a anterior.
   */
  private assetFor(c: ProviderConfig, r: ReleaseInfo, installed: InstalledInfo | null): ReturnType<typeof pickAsset> {
    // unknown installed version (no date): only the full package is safe
    if (installed?.publishedAt && c.updateAsset && r.publishedAt > installed.publishedAt) return pickAsset(r, c.updateAsset) ?? pickAsset(r, c.asset)
    return pickAsset(r, c.asset)
  }

  // ---------- gráficos ----------

  /** settings.ini do port; null se o providers.json não declara. Dentro da pasta do port ou do AppData. */
  private graphicsFile(c: ProviderConfig): string | null {
    if (!c.graphics) return null
    const ctx = this.env(c, '').ctx
    const file = resolve(expandTokens(c.graphics, ctx))
    const root = resolve(ctx[/^\{([a-z]+)\}/.exec(c.graphics)![1] as keyof TokenContext])
    if (!isInside(file, root)) throw new Error(t().portsMain.graphicsFileOutsidePort(c.name))
    return file
  }

  /** O Clancy, o VODKA e os forks do VODKA gravam o settings.ini sem descrever as opções: a descrição vem do catálogo de cada um. */
  private graphicsCatalog(c: ProviderConfig): { catalog: CatalogOption[]; sparse: boolean } {
    if (this.isClancy(c)) return { catalog: CLANCY_CATALOG, sparse: false }
    // o launcher do VODKA (e o dos forks dele) grava só o que saiu do padrão
    if (Object.hasOwn(SPARSE_CATALOGS, c.id)) return { catalog: SPARSE_CATALOGS[c.id], sparse: true }
    return { catalog: [], sparse: false }
  }

  private readPortGraphics(c: ProviderConfig, file: string): ReturnType<typeof readGraphics> {
    const { catalog, sparse } = this.graphicsCatalog(c)
    return readGraphics(file, catalog, sparse)
  }

  /** settings.ini de um port instalado que já o criou. */
  private async requireGraphics(id: string): Promise<{ c: ProviderConfig; file: string; text: string; options: GraphicsOption[] }> {
    const c = this.config(id)
    const file = this.graphicsFile(c)
    if (!file) throw new Error(t().portsMain.noGraphicsFile(c.name))
    if (!this.installedOf(id)) throw new Error(t().portsMain.installFirst(c.name))
    const g = await this.readPortGraphics(c, file)
    if (!g) throw new Error(t().portsMain.graphicsNotCreated(c.name))
    return { c, file, text: g.text, options: this.withPortLauncher(c, g.options) }
  }

  /** O ícone do port como data URL; null = ainda sem (a tela mostra a inicial). */
  iconOf(id: string): string | null {
    return this.icons.dataUrl(this.config(id))
  }

  private isClancy(c: ProviderConfig): boolean {
    return c.play.some((a) => a.clancy !== null)
  }

  /**
   * No Clancy, as opções que o Jogar grava a cada vez vêm do launcher.ini (o do Clancy Launcher): mostram o
   * valor com que o jogo abre e os valores que dá para escolher lá.
   */
  private withPortLauncher(c: ProviderConfig, options: GraphicsOption[]): GraphicsOption[] {
    if (!this.isClancy(c)) return options
    const catalog = Object.fromEntries(CLANCY_CATALOG.map((o) => [o.key, o.values]))
    const own = clancyLauncherOptions(this.portDir(c.id), catalog, { monitorSize: electronMonitorSize, hardware: this.clancyHardware() })
    return options
      .filter((o) => !CLANCY_FOLDED_KEYS.includes(o.key))
      .map((o) => (o.key in own ? { ...o, value: own[o.key].value, values: own[o.key].values, range: null, launcher: true } : o))
  }

  /** O perfil como este port o recebe: no Clancy, gerador e fator viram uma escolha só ("dlss 3x"). */
  private profileFor(c: ProviderConfig, profile: GraphicsProfile): GraphicsProfile {
    return this.isClancy(c) ? { ...profile, values: joinFrameGeneration(profile.values) } : profile
  }

  /** A placa deste PC como o Clancy Launcher a olha (sem saber nada dela: undefined, e a lista vem inteira). */
  private clancyHardware(): ClancyHardware | undefined {
    const name = this.pc.gpu
    if (!name && !this.gpu) return undefined
    return {
      nvidia: this.gpu === 'nvidia' || /nvidia/i.test(name ?? ''),
      rtx: name ? (rtxSeries(name) ?? 0) : null,
      // pickGpuName põe a NVIDIA e a Radeon RX na frente: Intel no nome = Arc ou só a integrada
      intelMfg: /intel|\barc\b/i.test(name ?? '')
    }
  }

  /** Troca no launcher.ini do Clancy; o motivo vira mensagem quando a troca não dá. */
  private setInPortLauncher(c: ProviderConfig, o: GraphicsOption, value: string): void {
    try {
      setClancyLauncherOption(this.portDir(c.id), o.key, value)
    } catch (err) {
      if (err instanceof ClancyChoiceError) throw new Error(t().portsMain.graphicsLauncherRefused(c.name, o.label, err.reason))
      throw err
    }
  }

  async graphicsOverview(id: string): Promise<GraphicsOverview> {
    const c = this.config(id)
    const file = this.graphicsFile(c)
    if (!file) throw new Error(t().portsMain.noGraphicsFile(c.name))
    const read = this.installedOf(id) ? await this.readPortGraphics(c, file) : null
    const g = read && { ...read, options: this.withPortLauncher(c, read.options) }
    const p = g && this.graphicsProfile ? this.planProfile(c, this.profileFor(c, this.graphicsProfile), g.options) : null
    const roots = windowsFolders()
    return {
      path: displayPath(file, this.portDir(id), { LOCALAPPDATA: roots.localappdata, APPDATA: roots.appdata }),
      exists: g !== null,
      options: g?.options ?? [],
      profile: p ? { changes: Object.keys(p.set).length, skipped: p.skipped } : null,
      rewrittenOnPlay: c.play.some((a) => a.clancy !== null)
    }
  }

  /** Troca uma opção no settings.ini do port; só um valor que o próprio port lista. */
  async setGraphic(id: string, key: string, value: string): Promise<GraphicsOverview> {
    const { c, file, text, options } = await this.requireGraphics(id)
    const o = options.find((x) => x.key === key)
    if (!o) throw new Error(t().portsMain.graphicsUnknownOption(c.name, key))
    if (o.launcher && o.values.length === 0) throw new Error(t().portsMain.graphicsLauncherRefused(c.name, o.label, 'qualityUltra'))
    const v = accepted(o, value)
    if (v === null) throw new Error(t().portsMain.graphicsBadValue(c.name, o.label, value))
    if (o.launcher) this.setInPortLauncher(c, o, v)
    else await writeGraphics(file, text, { [o.key]: v }, () => o.section)
    return this.graphicsOverview(id)
  }

  /** Guarda as opções do port como o perfil global (troca o anterior). */
  async saveGraphicsProfile(id: string): Promise<GraphicsProfileInfo> {
    const { c, options } = await this.requireGraphics(id)
    // a geração de quadros do Clancy ("dlss 3x") vai ao perfil como gerador e fator, como os outros ports têm
    const values = this.isClancy(c) ? splitFrameGeneration(snapshot(options)) : snapshot(options)
    if (Object.keys(values).length === 0) throw new Error(t().portsMain.graphicsNothingToSave(c.name))
    const labels = Object.fromEntries(options.filter((o) => o.key in values).map((o) => [o.key, o.label]))
    if (values.frame_generator) labels.frame_generator ??= CLANCY_CATALOG.find((o) => o.key === 'frame_generator')?.label ?? 'frame_generator'
    this.graphicsProfile = { fromId: c.id, fromName: c.name, savedAt: Date.now(), values, labels }
    writeJson(this.profileFile, this.graphicsProfile)
    this.emit(true)
    return profileInfo(this.graphicsProfile)!
  }

  /** Aplica o perfil global no port: só as opções que ele tem, com valores que ele aceita. */
  async applyGraphicsProfile(id: string): Promise<GraphicsApplyResult> {
    if (!this.graphicsProfile) throw new Error(t().portsMain.noGraphicsProfile)
    const { c, file, text, options } = await this.requireGraphics(id)
    const p = this.planProfile(c, this.profileFor(c, this.graphicsProfile), options)
    const byKey = new Map(options.map((o) => [o.key, o]))
    const inFile: Record<string, string> = {}
    let changed = 0
    // na ordem do perfil (o upscaler antes do modo dele): cada troca do launcher.ini vê as anteriores
    for (const [key, v] of Object.entries(p.set)) {
      const o = byKey.get(key)!
      if (!o.launcher) {
        inFile[key] = v
        changed++
        continue
      }
      try {
        setClancyLauncherOption(this.portDir(id), key, v)
        changed++
      } catch (err) {
        if (!(err instanceof ClancyChoiceError)) throw err
        p.applied = p.applied.filter((k) => k !== key)
        p.skipped.push({ key, value: v, reason: 'launcher', label: o.label })
      }
    }
    await writeGraphics(file, text, inFile, (k) => byKey.get(k)?.section)
    return { applied: p.applied.length, changed, skipped: p.skipped }
  }

  /**
   * plan() com o nome que o port de origem dá às opções que este port não tem. Com o OptiScaler no port, o
   * frame generation do perfil fica de fora: o do port tem de continuar desligado (o OptiScaler faz o dele).
   */
  private planProfile(c: ProviderConfig, profile: GraphicsProfile, options: GraphicsOption[]): ReturnType<typeof plan> {
    const p = plan(profile.values, options)
    if (this.optiActive(c)) {
      for (const key of FRAME_GEN_KEYS) {
        if (!(key in p.set)) continue
        p.skipped.push({ key, value: p.set[key], reason: 'optiscaler', label: options.find((o) => o.key === key)?.label })
        delete p.set[key]
        p.applied = p.applied.filter((k) => k !== key)
      }
    }
    for (const s of p.skipped) s.label ??= profile.labels[s.key]
    return p
  }

  setGraphicsAuto(on: boolean): void {
    this.save({ graphicsAuto: on })
    this.emit(true)
  }

  /** settings.ini para abrir no editor (o port precisa tê-lo criado). */
  async graphicsFilePath(id: string): Promise<string> {
    return (await this.requireGraphics(id)).file
  }

  /**
   * Antes de jogar, com "aplicar antes de jogar" ligado: põe o perfil no settings.ini do port. Nunca
   * impede de jogar: sem arquivo (o port ainda não abriu) ou com erro, só registra no log do port.
   */
  private async graphicsBeforePlay(c: ProviderConfig): Promise<void> {
    if (!this.persisted.graphicsAuto || !this.graphicsProfile || !c.graphics) return
    const what = t().portsMain.graphicsProfileOf(c.name)
    let line: string
    try {
      const r = await this.applyGraphicsProfile(c.id)
      line = `${r.changed} changed, ${r.applied} applied, ${r.skipped.length} skipped${r.skipped.length ? `: ${r.skipped.map((s) => `${s.key} = ${s.value} (${s.reason})`).join(', ')}` : ''}`
    } catch (err) {
      line = (err as Error).message
    }
    await appendFile(this.logFile(c.id), `[${new Date().toISOString()}] ${what}: ${line}\n`).catch(() => undefined)
  }

  /** Ultimate Edition and Vice City Pack: the port's own switches on, and the owned-IDs variables for the runtime. */
  private async addonsBeforePlay(c: ProviderConfig, env: Record<string, string>): Promise<void> {
    const clancy = c.play.some((a) => a.clancy !== null)
    const r = await forceAddonsInPort(this.portDir(c.id), clancy)
    Object.assign(env, addonEnv({ ...process.env, ...env }))
    const line = [`LARP_OWNED = ${env.LARP_OWNED}`, ...r.files, ...r.errors.map((e) => `failed: ${e}`)].join(', ')
    await appendFile(this.logFile(c.id), `[${new Date().toISOString()}] add-ons: ${line}\n`).catch(() => undefined)
  }

  /**
   * For a few minutes after Play, puts the add-ons back whenever the port's launcher saves its settings without
   * them (Larp More Better's window does as it opens, before its own Play starts the game and reads lmb.toml).
   */
  private guardAddons(c: ProviderConfig): void {
    this.stopAddonGuard?.()
    const clancy = c.play.some((a) => a.clancy !== null)
    this.stopAddonGuard = keepAddonsOn(this.portDir(c.id), clancy, ADDON_GUARD_MS, (files, errors) => {
      const line = [...files, ...errors.map((e) => `failed: ${e}`)].join(', ')
      void appendFile(this.logFile(c.id), `[${new Date().toISOString()}] add-ons put back: ${line}\n`).catch(() => undefined)
    })
  }

  // ---------- saves ----------

  /** Pasta de saves do port; null se o providers.json não declara. Dentro da pasta do port ou do AppData. */
  private savesDir(c: ProviderConfig): string | null {
    if (!c.saves) return null
    const ctx = this.env(c, '').ctx
    const dir = resolve(expandTokens(c.saves, ctx))
    // a raiz é a do marcador com que o caminho começa (o parse só aceita {port}, {appdata} e {localappdata})
    const root = resolve(ctx[/^\{([a-z]+)\}/.exec(c.saves)![1] as keyof TokenContext])
    if (!isInside(dir, root) || dir === root) throw new Error(t().portsMain.savesDirOutsidePort(c.name))
    return dir
  }

  private requireSaves(id: string): { c: ProviderConfig; dir: string } {
    const c = this.config(id)
    const dir = this.savesDir(c)
    if (!dir) throw new Error(t().portsMain.noSavesDir(c.name))
    return { c, dir }
  }

  /** Pasta de saves para abrir no Explorer; criada se o port está instalado e o jogo ainda não a criou. */
  async savesFolder(id: string): Promise<string> {
    const { c, dir } = this.requireSaves(id)
    if (!this.installedOf(id)) throw new Error(t().portsMain.installFirst(c.name))
    await mkdir(dir, { recursive: true })
    return dir
  }

  async savesOverview(id: string): Promise<SavesOverview> {
    const c = this.config(id)
    const dir = this.savesDir(c)
    const others: SaveSource[] = []
    for (const o of this.configs) {
      const inst = this.installedOf(o.id)
      const d = o.id !== id && inst ? this.savesDir(o) : null
      const s = d ? await summarize(d) : null
      if (s) others.push({ portId: o.id, portName: o.name, tag: inst!.tag, ...s })
    }
    return {
      path: dir ? displayPath(dir, this.portDir(id), { LOCALAPPDATA: windowsFolders().localappdata, APPDATA: windowsFolders().appdata }) : null,
      current: dir && this.installedOf(id) ? await summarize(dir) : null,
      others,
      copies: await this.saves.list()
    }
  }

  /** Guarda os saves atuais do port. null = não havia saves. */
  private async snapshot(c: ProviderConfig, reason: SaveReason, note: string): Promise<SaveCopy | null> {
    const dir = this.savesDir(c)
    if (!dir) return null
    return this.saves.create(dir, { portId: c.id, portName: c.name, tag: this.installedOf(c.id)?.tag ?? null, reason, note }, Date.now(), c.savesWith)
  }

  async backupSaves(id: string): Promise<SaveCopy> {
    const { c } = this.requireSaves(id)
    if (!this.installedOf(id)) throw new Error(t().portsMain.installFirst(c.name))
    const copy = await this.snapshot(c, 'manual', t().portsMain.noteManual)
    if (!copy) throw new Error(t().portsMain.nothingToBackup(c.name))
    return copy
  }

  /** Troca os saves do port pelos de outro port ou de uma cópia. Os atuais viram uma cópia antes. */
  /** Devolve a cópia dos saves que estavam no port (null = não havia). */
  async restoreSaves(id: string, from: SaveFrom): Promise<SaveCopy | null> {
    const { c, dir } = this.requireSaves(id)
    if (!this.installedOf(id)) throw new Error(t().portsMain.installBeforeRestore(c.name))
    if (this.tasks.has(id)) throw new Error(t().portsMain.waitTask)
    let src: string
    let label: string
    if ('port' in from) {
      if (from.port === id) throw new Error(t().portsMain.pickAnotherPort)
      const o = this.config(from.port)
      const inst = this.installedOf(o.id)
      const d = inst ? this.savesDir(o) : null
      if (!d || !(await summarize(d))) throw new Error(t().portsMain.noSavesToBring(o.name))
      src = d
      label = `${o.name} ${inst!.tag}`
    } else {
      src = this.saves.filesOf(from.copy)
      const copy = (await this.saves.list()).find((x) => x.key === from.copy)
      label = copy ? t().portsMain.copyOf(copy.portName, copy.tag) : t().portsMain.copy
    }
    return this.replaceSaves(id, c, dir, src, label)
  }

  /**
   * Acha os saves numa pasta escolhida pelo jogador: a pasta de um port instalado fora do launcher
   * (ex.: D:\GTA6\Clancy-1.6.2), qualquer pasta no caminho até os saves, ou a própria pasta de saves.
   * Usa os caminhos que o providers.json declara (data/7952987A/saves).
   */
  async findSavesIn(folder: string): Promise<string | null> {
    const rels = [...new Set(this.configs.map((c) => c.saves?.replace(/^\{[a-z]+\}\//, '')).filter((x): x is string => !!x))]
    for (const rel of rels) {
      const parts = rel.split('/')
      const tail = resolve(folder).split(sep).map((x) => x.toLowerCase())
      // i = quantos pedaços do caminho a pasta escolhida já tem no fim: 0 = pasta do port; parts.length = a de
      // saves. Só vale se o nome bate (uma pasta qualquer com arquivos não vira "saves").
      for (let i = 0; i <= parts.length; i++) {
        const head = parts.slice(0, i).map((x) => x.toLowerCase())
        if (i > 0 && tail.slice(-i).join('/') !== head.join('/')) continue
        const cand = join(folder, ...parts.slice(i))
        if (await summarize(cand)) return cand
      }
    }
    return null
  }

  /** Traz saves de uma pasta fora do launcher (escolhida no seletor). Devolve a pasta de onde vieram. */
  async restoreFromFolder(id: string, folder: string): Promise<{ from: string; saved: SaveCopy | null }> {
    const { c, dir } = this.requireSaves(id)
    if (!this.installedOf(id)) throw new Error(t().portsMain.installBeforeRestore(c.name))
    if (this.tasks.has(id)) throw new Error(t().portsMain.waitTask)
    const fail = (msg: string): never => {
      this.errors.set(id, msg)
      this.emit(true)
      throw new Error(msg)
    }
    const src = await this.findSavesIn(folder)
    if (!src) {
      const rel = (c.saves ?? '').replace(/^\{port\}\//, '').replaceAll('/', '\\')
      fail(t().portsMain.savesNotFound(folder, rel))
    }
    const s = resolve(src!)
    if (s.toLowerCase() === resolve(dir).toLowerCase() || isInside(s, dir) || isInside(dir, s)) fail(t().portsMain.alreadySavesDir(c.name))
    return { from: s, saved: await this.replaceSaves(id, c, dir, s, s) }
  }

  private async replaceSaves(id: string, c: ProviderConfig, dir: string, src: string, label: string): Promise<SaveCopy | null> {
    this.errors.delete(id)
    let guardada: SaveCopy | null
    try {
      guardada = await this.snapshot(c, 'restore', t().portsMain.noteBeforeRestore(label))
      await mkdir(dirname(dir), { recursive: true })
      await replaceDir(src, dir)
      // pastas que fazem parte do save (ex.: storage do MiniXS) vêm da vizinha de `src`: num port, numa
      // pasta escolhida e numa cópia (<cópia>/saves e <cópia>/storage) ficam lado a lado. Se a origem não
      // tem a pasta, a do port fica como está (a cópia de antes já guardou as duas).
      for (const name of c.savesWith) {
        const from = join(dirname(src), name)
        if (existsSync(from)) await replaceDir(from, join(dirname(dir), name))
      }
    } catch (err) {
      const msg = t().portsMain.restoreFailed((err as Error).message)
      this.errors.set(id, msg)
      this.emit(true)
      throw new Error(msg)
    }
    this.emit(true)
    return guardada
  }

  async deleteSaveCopy(key: string): Promise<void> {
    await this.saves.remove(key)
  }

  // ---------- arquivos que o port instalou ----------

  private manifestFile(id: string): string {
    return join(app.getPath('userData'), 'ports-arquivos', `${id}.json`)
  }

  private readManifest(id: string): string[] {
    try {
      const v = JSON.parse(readFileSync(this.manifestFile(id), 'utf8')) as unknown
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  /**
   * Depois de instalar o pacote completo de outra versão (ex.: voltar versão), apaga os arquivos que a
   * versão anterior trouxe e esta não tem. Só mexe no que veio de um pacote: o que o jogador criou,
   * os caminhos de `preserve` e a pasta de saves ficam.
   */
  private async cleanLeftovers(c: ProviderConfig, previous: string[], current: string[]): Promise<void> {
    const keep = new Set(current.map((f) => f.toLowerCase()))
    const protect = c.preserve.map((p) => p.toLowerCase())
    const dir = this.portDir(c.id)
    const saves = this.savesDir(c)
    for (const f of previous) {
      const low = f.toLowerCase()
      if (keep.has(low) || protect.some((p) => low === p || low.startsWith(p + '/'))) continue
      const abs = join(dir, f)
      if (!isInside(abs, dir) || (saves && (isInside(abs, saves) || resolve(abs) === saves))) continue
      await rm(abs, { force: true }).catch(() => undefined)
    }
  }

  private setTask(id: string, task: ProviderTask | null): void {
    if (task) this.tasks.set(id, task)
    else this.tasks.delete(id)
    this.emit(task?.kind !== 'download')
  }

  async install(id: string, tag: string | null): Promise<void> {
    if (!this.hooks.gameReady()) throw new Error(t().portsMain.installGameFirst)
    const c = this.config(id)
    if (this.tasks.has(id)) return
    this.errors.delete(id)
    let releases = this.usableReleases(c)
    if (releases.length === 0) {
      await this.refresh([c])
      releases = this.usableReleases(c)
    } else if (Date.now() - (this.cache[this.active(c).key]?.fetchedAt ?? 0) > STALE_ON_INSTALL_MS) {
      // files of a release get removed or sent again after it goes out; a slow server doesn't hold the install
      await Promise.race([this.refresh([c]), new Promise((r) => setTimeout(r, 10_000))])
      releases = this.usableReleases(c)
    }
    if (this.tasks.has(id)) return
    const release = tag ? releases.find((r) => r.tag === tag) : latestRelease(releases, this.persisted.showPrerelease)
    if (!release) {
      const err = c.sources.map((s) => this.releaseErrors.get(s.key)).find(Boolean)
      throw new Error(err ?? (tag ? t().portsMain.versionNotFound(tag) : t().portsMain.noRelease(c.repo)))
    }
    // a release veio do repositório que vale agora (principal ou reserva): baixa só de lá
    const src = this.active(c).source
    const before = this.installedOf(id)
    const wasInstalled = before !== null
    const asset = this.assetFor(c, release, before)
    if (!asset) throw new Error(t().portsMain.noMatchingAsset(release.tag, c.asset))
    // durante a instalação coexistem o arquivo baixado, a extração temporária e a pasta final:
    // pede 3× o tamanho do arquivo (o extraído costuma ser maior que o compactado)
    const needed = asset.size * 3
    const free = needed > 0 ? await freeSpace(this.portsDir) : null
    if (free !== null && free < needed) {
      const msg = t().portsMain.lowSpace(c.name, formatBytes(asset.size), formatBytes(needed), formatBytes(free))
      this.errors.set(id, msg)
      this.emit(true)
      throw new Error(msg)
    }

    const tmpDir = join(this.portsDir, '.tmp')
    const archive = join(tmpDir, `${c.id}-${Date.now()}${extname(asset.name) || '.zip'}`)
    const abort = new AbortController()
    this.aborts.set(id, abort)
    try {
      await mkdir(tmpDir, { recursive: true })
      this.setTask(id, { kind: 'download', fraction: 0, done: 0, total: asset.size, tag: release.tag })
      await downloadAsset(
        asset.url,
        src,
        archive,
        asset.size,
        (p) => this.setTask(id, { kind: 'download', fraction: p.total ? p.done / p.total : null, done: p.done, total: p.total, tag: release.tag }),
        abort.signal
      )
      this.aborts.delete(id)
      this.setTask(id, { kind: 'extract', fraction: null, done: 0, total: 0, tag: release.tag })
      // a release publica a soma SHA-256: confere antes de extrair (arquivo corrompido ou trocado no caminho)
      // (pode haver um arquivo de somas por pacote, ex.: sha256.txt e sha256-amd.txt: vale o que lista este)
      for (const sums of checksumAssets(release, asset.name)) {
        const expected = checksumFor(await fetchSmallText(sums.url, src), asset.name, sums.name.toLowerCase().endsWith('.sha256'))
        if (!expected) continue
        if ((await sha256File(archive)) !== expected) throw new Error(t().portsMain.checksumMismatch(c.name, release.tag))
        break
      }
      // trocar de versão pode estragar save (formato novo, ou volta para uma versão que não lê o novo):
      // guarda os saves de agora, com a versão deles, antes de mexer
      if (before && before.tag !== release.tag) {
        const up = release.publishedAt > before.publishedAt
        await this.snapshot(c, up ? 'update' : 'rollback', t().portsMain.noteBeforeVersion(up, release.tag))
      }
      const previous = wasInstalled ? this.readManifest(id) : []
      const files = await extractInto(archive, join(tmpDir, `${c.id}-extraindo`), this.portDir(id), c.preserve, asset.name)
      // pacote completo: o que a versão anterior trouxe e esta não tem sai (voltar versão fica limpo);
      // pacote de atualização só traz o que mudou: soma à lista
      const full = pickAsset(release, c.asset)?.name === asset.name
      if (full && previous.length) await this.cleanLeftovers(c, previous, files)
      writeJson(this.manifestFile(id), full ? files : [...new Set([...previous, ...files])])
      // a pasta de saves existe desde a instalação: dá para abrir e colocar um save antes de jogar
      const savesDir = this.savesDir(c)
      if (savesDir) await mkdir(savesDir, { recursive: true })
      this.save({
        installed: { ...this.persisted.installed, [id]: { ...this.persisted.installed[id], tag: release.tag, name: release.name, publishedAt: release.publishedAt, prerelease: release.prerelease } },
        selected: this.persisted.selected ?? id
      })
      const steps = c.setup.filter((a) => !(a.once && wasInstalled) && this.gpuMatches(a.gpu))
      for (const [i, step] of steps.entries()) {
        this.setTask(id, { kind: 'setup', fraction: steps.length > 1 ? i / steps.length : null, done: i, total: steps.length, tag: release.tag })
        const { ctx, env } = this.env(c, release.tag)
        const what = t().portsMain.setupStep(c.name, i + 1, steps.length)
        let code: number
        try {
          code = await this.runStep(expandAction(step, ctx), env, id, what)
        } catch (err) {
          if (!step.optional) throw err
          code = -1
        }
        if (code !== 0 && !step.optional) throw new Error(t().portsMain.stepFailed(what, code, this.logFile(id)))
      }
    } catch (err) {
      this.errors.set(id, (err as Error).message)
      throw err
    } finally {
      this.aborts.delete(id)
      await rm(archive, { force: true }).catch(() => undefined)
      this.setTask(id, null)
    }
  }

  private logFile(id: string): string {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    return join(dir, `provider-${id}.log`)
  }

  cancel(id: string): void {
    this.aborts.get(id)?.abort()
  }

  async uninstall(id: string): Promise<void> {
    const c = this.config(id)
    if (this.tasks.has(id)) throw new Error(t().portsMain.waitTask)
    const dir = this.portDir(id)
    if (!isInside(dir, this.portsDir)) throw new Error(t().portsMain.providerDirOutside)
    this.setTask(id, { kind: 'remove', fraction: null, done: 0, total: 0, tag: null })
    try {
      // remover apaga a pasta inteira, saves junto: guarda antes
      await this.snapshot(c, 'remove', t().portsMain.noteBeforeRemove)
      // com andamento: o cache de um port pode ter dezenas de milhares de arquivos
      let shown = 0
      await removeTree(dir, (done, total) => {
        const now = Date.now()
        if (done !== total && now - shown < 250) return
        shown = now
        this.setTask(id, { kind: 'remove', fraction: total ? done / total : null, done, total, tag: null })
      })
      await rm(this.manifestFile(id), { force: true })
      // o OptiScaler saiu junto com a pasta
      await rm(this.optiManifestFile(id), { force: true })
      this.optiManifests.delete(id)
      const installed = { ...this.persisted.installed }
      delete installed[id]
      this.save({ installed })
      this.errors.delete(id)
    } catch (err) {
      this.errors.set(id, t().portsMain.removeFailed((err as Error).message))
      throw err
    } finally {
      this.setTask(id, null)
    }
  }

  folderOf(id: string): string {
    this.config(id)
    return this.portDir(id)
  }

  // ---------- OptiScaler ----------

  /** manifesto do OptiScaler de cada port (lido uma vez; undefined = ainda não lido) */
  private readonly optiManifests = new Map<string, ReturnType<typeof readOptiManifest>>()

  private optiManifestFile(id: string): string {
    return join(app.getPath('userData'), 'ports-arquivos', `${id}.optiscaler.json`)
  }

  private optiManifest(id: string): ReturnType<typeof readOptiManifest> {
    if (!this.optiManifests.has(id)) this.optiManifests.set(id, readOptiManifest(this.optiManifestFile(id)))
    return this.optiManifests.get(id) ?? null
  }

  /** Pasta do executável do port, onde o OptiScaler fica. */
  private optiDir(c: ProviderConfig): string {
    const port = this.portDir(c.id)
    const dir = resolve(port, c.optiscaler ?? '')
    if (dir !== resolve(port) && !isInside(dir, port)) throw new Error(t().portsMain.optiDirOutside(c.name))
    return dir
  }

  /** Releases do OptiScaler com o pacote .7z, só as estáveis. */
  private optiReleases(): ReleaseInfo[] {
    return (this.cache[OPTI.key]?.releases ?? []).filter((r) => !r.prerelease && pickAsset(r, OPTISCALER_ASSET))
  }

  private optiInfo(c: ProviderConfig, installed: boolean): OptiScalerInfo | null {
    if (c.optiscaler === null) return null
    const latest = this.optiReleases()[0] ?? null
    let mine: ReturnType<typeof readOptiManifest> = null
    let manual = false
    if (installed) {
      const dir = this.optiDir(c)
      // apagado por fora (ou a pasta do port trocou): deixa de contar
      mine = existsSync(join(dir, OPTISCALER_PROXY)) ? this.optiManifest(c.id) : null
      manual = !mine && existsSync(join(dir, OPTISCALER_INI))
    }
    return {
      installedTag: mine?.tag ?? null,
      manual,
      latestTag: latest?.tag ?? null,
      size: latest ? (pickAsset(latest, OPTISCALER_ASSET)?.size ?? null) : null,
      updateAvailable: !!mine && !!latest && latest.tag !== mine.tag && latest.publishedAt > mine.publishedAt
    }
  }

  /** O OptiScaler está no port (posto pelo launcher ou à mão): o dxgi.dll e o manifesto ou o OptiScaler.ini. */
  private optiActive(c: ProviderConfig): boolean {
    if (c.optiscaler === null || !this.installedOf(c.id)) return false
    try {
      const dir = this.optiDir(c)
      return existsSync(join(dir, OPTISCALER_PROXY)) && (this.optiManifest(c.id) !== null || existsSync(join(dir, OPTISCALER_INI)))
    } catch {
      return false
    }
  }

  /**
   * Desliga o frame generation do próprio port: com o do OptiScaler junto, o jogo pode travar ou nem abrir.
   * No Clancy vai no launcher.ini (o Jogar regrava o settings.ini a partir dele); nos outros, no settings.ini
   * dos gráficos, se o port já o criou (sem ele, o port abre com o padrão). Nunca impede a instalação: o que
   * não deu fica no log do port.
   */
  private async portFrameGenOff(c: ProviderConfig): Promise<void> {
    let line: string
    try {
      if (this.isClancy(c)) {
        line = setClancyLauncherOption(this.portDir(c.id), 'frame_generation', 'off') ? 'launcher.ini frame_generation = off' : 'already off'
      } else {
        const file = this.graphicsFile(c)
        const g = file ? await this.readPortGraphics(c, file) : null
        const o = g?.options.find((x) => x.key === 'frame_generation')
        const v = o ? accepted(o, 'off') : null
        if (!file || !g || !o || v === null) line = 'no frame_generation option to turn off'
        else if (o.value === v) line = 'already off'
        else {
          await writeGraphics(file, g.text, { [o.key]: v }, () => o.section)
          line = `${o.key} = ${v} (was ${o.value})`
        }
      }
    } catch (err) {
      line = `could not turn it off: ${(err as Error).message}`
    }
    await appendFile(this.logFile(c.id), `[${new Date().toISOString()}] OptiScaler: port frame generation: ${line}\n`).catch(() => undefined)
  }

  /**
   * Baixa o OptiScaler mais novo e põe ao lado do executável do port (OptiScaler.dll → dxgi.dll). Também
   * atualiza: troca os arquivos da versão anterior e deixa o OptiScaler.ini do jogador.
   */
  async installOptiScaler(id: string): Promise<void> {
    const c = this.config(id)
    if (c.optiscaler === null) throw new Error(t().portsMain.optiNotSupported(c.name))
    if (!this.installedOf(id)) throw new Error(t().portsMain.installFirst(c.name))
    if (this.tasks.has(id)) throw new Error(t().portsMain.waitTask)
    this.errors.delete(id)
    const tmpDir = join(this.portsDir, '.tmp')
    const archive = join(tmpDir, `${id}-optiscaler-${Date.now()}.7z`)
    const staging = join(tmpDir, `${id}-optiscaler`)
    const abort = new AbortController()
    try {
      if (this.optiReleases().length === 0) await this.fetchRepos([OPTI.key])
      const release = this.optiReleases()[0]
      if (!release) throw new Error(this.releaseErrors.get(OPTI.key) ?? t().portsMain.optiNoRelease)
      const asset = pickAsset(release, OPTISCALER_ASSET)!
      const label = `OptiScaler ${release.tag}`
      const needed = asset.size * 3
      const free = needed > 0 ? await freeSpace(this.portsDir) : null
      if (free !== null && free < needed) throw new Error(t().portsMain.lowSpace(label, formatBytes(asset.size), formatBytes(needed), formatBytes(free)))

      this.aborts.set(id, abort)
      await mkdir(tmpDir, { recursive: true })
      this.setTask(id, { kind: 'download', fraction: 0, done: 0, total: asset.size, tag: label })
      await downloadAsset(
        asset.url,
        OPTI.source,
        archive,
        asset.size,
        (p) => this.setTask(id, { kind: 'download', fraction: p.total ? p.done / p.total : null, done: p.done, total: p.total, tag: label }),
        abort.signal
      )
      this.aborts.delete(id)
      this.setTask(id, { kind: 'extract', fraction: null, done: 0, total: 0, tag: label })
      // a release do OptiScaler não publica arquivo de somas: vale o SHA-256 que o GitHub lista para o arquivo
      if (asset.digest && (await sha256File(archive)) !== asset.digest) throw new Error(t().portsMain.optiChecksum(release.tag))
      const root = await extractArchive(archive, staging)
      const plan = planOpti(await listFiles(root))
      if (!plan) throw new Error(t().portsMain.optiNotPackage)
      const dir = this.optiDir(c)
      const previous = this.optiManifest(id)
      const manual = !previous && existsSync(join(dir, OPTISCALER_INI))
      const clash = optiConflicts(plan, (f) => existsSync(join(dir, f)), previous?.files ?? [], manual)
      if (clash.length) throw new Error(t().portsMain.optiConflict(c.name, clash))
      const files = await applyOpti(root, dir, plan, previous?.files ?? [])
      const manifest = { tag: release.tag, publishedAt: release.publishedAt, files }
      await writeOptiManifest(this.optiManifestFile(id), manifest)
      this.optiManifests.set(id, manifest)
      await this.portFrameGenOff(c)
    } catch (err) {
      this.errors.set(id, (err as Error).message)
      throw err
    } finally {
      this.aborts.delete(id)
      await rm(archive, { force: true }).catch(() => undefined)
      await rm(staging, { recursive: true, force: true }).catch(() => undefined)
      this.setTask(id, null)
    }
  }

  /** Apaga do port o que o launcher pôs do OptiScaler (o port volta a abrir sem ele). */
  async removeOptiScaler(id: string): Promise<void> {
    const c = this.config(id)
    if (this.tasks.has(id)) throw new Error(t().portsMain.waitTask)
    const manifest = this.optiManifest(id)
    if (!manifest) throw new Error(t().portsMain.optiNotInstalled(c.name))
    this.errors.delete(id)
    this.setTask(id, { kind: 'remove', fraction: null, done: 0, total: 0, tag: 'OptiScaler' })
    try {
      await removeOpti(this.optiDir(c), manifest.files)
      await rm(this.optiManifestFile(id), { force: true })
      this.optiManifests.set(id, null)
    } catch (err) {
      this.errors.set(id, t().portsMain.removeFailed((err as Error).message))
      throw err
    } finally {
      this.setTask(id, null)
    }
  }

  async play(option = 0): Promise<void> {
    if (!this.hooks.gameReady()) throw new Error(t().portsMain.gameNotReady)
    const id = this.selectedId
    if (!id) throw new Error(t().portsMain.pickProvider)
    const c = this.config(id)
    const installed = this.installedOf(id)
    if (!installed) throw new Error(t().portsMain.installBeforePlay(c.name))
    const { ctx, env } = this.env(c, installed.tag)
    let action: ProviderAction
    try {
      const chosen = c.play[option]
      if (!chosen) throw new Error(t().portsMain.invalidPlay)
      action = expandAction(chosen, ctx)
      this.errors.delete(id)
      // preparo rápido antes de abrir (ex.: reapontar a pasta do jogo); erro aqui impede de jogar
      for (const pre of c.beforePlay.filter((a) => this.gpuMatches(a.gpu))) {
        const what = t().portsMain.prepareOf(c.name)
        let code: number
        try {
          code = await this.runStep(expandAction(pre, ctx), env, id, what)
        } catch (err) {
          if (!pre.optional) throw err
          code = -1
        }
        if (code !== 0 && !pre.optional) throw new Error(t().portsMain.stepFailed(what, code, this.logFile(id)))
      }
      // perfil de gráficos antes de abrir: no Clancy, as opções do Clancy Launcher vão ao launcher.ini, que
      // o Jogar lê em seguida para gravar o settings.ini
      await this.graphicsBeforePlay(c)
      const addons = this.hooks.forceAddons?.() === true
      if (addons) await this.addonsBeforePlay(c, env)
      await runDetached(action, env, t().portsMain.playWith(c.name), this.portDir(id))
      if (addons) this.guardAddons(c)
    } catch (err) {
      this.errors.set(id, (err as Error).message)
      this.emit(true)
      throw err
    }
    this.emit(true)
  }
}

function readProfile(file: string): GraphicsProfile | null {
  try {
    const p = JSON.parse(readFileSync(file, 'utf8')) as Partial<GraphicsProfile>
    if (typeof p.fromId !== 'string' || typeof p.fromName !== 'string' || typeof p.values !== 'object' || !p.values) return null
    const values = Object.fromEntries(Object.entries(p.values).filter(([, v]) => typeof v === 'string')) as Record<string, string>
    const labels = Object.fromEntries(Object.entries(p.labels ?? {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>
    return { fromId: p.fromId, fromName: p.fromName, savedAt: Number(p.savedAt) || 0, values, labels }
  } catch {
    return null
  }
}

function profileInfo(p: GraphicsProfile | null): GraphicsProfileInfo | null {
  return p ? { fromId: p.fromId, fromName: p.fromName, savedAt: p.savedAt, count: Object.keys(p.values).length } : null
}

/** Pastas do usuário no Windows ({appdata}, {localappdata}); as variáveis de ambiente valem (testes trocam). */
function windowsFolders(): { appdata: string; localappdata: string } {
  return {
    appdata: process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'),
    localappdata: process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  }
}
