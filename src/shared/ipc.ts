/**
 * Contrato tipado entre main, preload e renderer.
 * Toda chamada invoke devolve Result<T>; eventos do main levam um único payload.
 */

import type { Locale, LocalePref } from './i18n/locale'

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export type Phase =
  | 'unconfigured' // magnet vazio no game.config
  | 'idle' // pronto para baixar
  | 'resolving' // buscando metadados do magnet
  | 'downloading'
  | 'paused'
  | 'postInstall' // rodando os passos depois do download
  | 'verifying' // conferindo os arquivos do jogo com o .torrent
  | 'ready' // pronto para jogar
  | 'error'

export interface ProgressInfo {
  /** 0..1 */
  fraction: number
  completedBytes: number
  totalBytes: number
  /** bytes/s suavizado */
  speed: number
  /** segundos restantes; null = ainda calculando */
  eta: number | null
  peers: number
  seeders: number
}

export interface StepInfo {
  id: string
  label: string
  status: 'pending' | 'running' | 'done' | 'error'
  /** 0..1 quando o passo reporta progresso próprio */
  fraction?: number
  /** o passo ainda procura quem compartilhe (sem dados chegando): a UI mostra "procurando" no lugar da % */
  searching?: boolean
}

/** Uma versão (release do GitHub) de um provider. */
export interface ProviderVersion {
  tag: string
  name: string
  publishedAt: string
  prerelease: boolean
  /** tamanho do arquivo que será baixado; null = a release não tem arquivo compatível */
  size: number | null
}

/** Resultado de "Verificar arquivos": o que difere do torrent. */
export interface VerifyResult {
  /** quando terminou (ms) */
  checkedAt: number
  /** arquivos conferidos (sem os pulados) */
  files: number
  damaged: number
  missing: number
  /** arquivos que os passos de instalação mudam de propósito: não conferidos */
  skipped: number
  /** bytes dos arquivos a reparar */
  repairBytes: number
  /** alguns caminhos com problema (relativos à pasta do jogo), para a tela mostrar */
  sample: string[]
}

export interface VerifyState {
  /** dá para verificar agora: jogo baixado pelo launcher, com o .torrent na pasta */
  available: boolean
  /** última verificação desta sessão; null = nenhuma */
  result: VerifyResult | null
  /** o download em andamento é um reparo (cancelar não apaga o jogo) */
  repairing: boolean
}

export interface ProviderTask {
  kind: 'download' | 'extract' | 'setup' | 'remove'
  /** 0..1; null = sem como medir */
  fraction: number | null
  done: number
  total: number
  /** versão sendo instalada */
  tag: string | null
}

/** FPS médio dos testes do PortWatch Lab com a placa deste PC. */
export interface FpsStat {
  avg: number
  /** quantos testes entraram na média */
  reports: number
  /** true = só testes com o mesmo processador também (o setup deste PC) */
  sameCpu: boolean
  /** GB de memória quando a média usou só testes com a mesma memória deste PC; null = qualquer memória */
  ram: number | null
}

/** O que o PortWatch diz de um port (portwatch-vi.xyz). */
export interface PortwatchStats {
  /** id do build no PortWatch */
  build: string
  /** % na corrida (pontuação do Lab, 0-100); null = ainda sem pontuação */
  race: number | null
  /** ray tracing ligado (o único modo que o PortWatch testa); null = nenhum teste recente com a placa deste PC */
  fps: FpsStat | null
  /** o port recomendado para este PC entre os da lista */
  recommended: boolean
}

export type ConsoleProfile = 'series-x' | 'series-s'

/** FPS que o estimador do actiVIty dá para este PC, no perfil de console recomendado. */
export interface ActivityEstimate {
  /** a placa deste PC como o actiVIty escreve (ex.: "RTX 5070") */
  gpu: string
  /** Series X quando a estimativa passa de 30 FPS, senão Series S */
  profile: ConsoleProfile
  /** FPS médio no perfil recomendado, ray tracing no mínimo */
  fps: number
  /** faixa de ±25% da estimativa */
  low: number
  high: number
  /** um teste do actiVIty com esta placa e este perfil, no lugar da estimativa */
  measured: boolean
  /** o outro perfil, para comparar */
  other: { profile: ConsoleProfile; fps: number }
  /** com ray tracing ligado, no perfil recomendado */
  fpsRt: number
  /** abaixo de 30 FPS mesmo no Series S */
  heavy: boolean
  /** processador fora da lista do actiVIty (contou como neutro) ou placa de notebook aproximada pela de mesa */
  approx: boolean
}

/** O que o actiVIty (activity.wtf) diz de um port: a reserva para os que o PortWatch não acompanha. */
export interface ActivityStats {
  /** id do build no actiVIty */
  build: string
  name: string
  /** página do build no site */
  url: string
  /** posição no ranking; null = sem nota */
  rank: number | null
  /** nota 0-100 */
  score: number | null
  /** "Playable", "In-Game", "Boots", "Menus", "Not Booting", "Private" */
  status: string | null
  /** testado no PC de referência do site (false = estimado) */
  verified: boolean
  /** null = sem estimativa para este PC: ver `missing` */
  estimate: ActivityEstimate | null
  /** gpu = placa fora da lista do site; vendor = o port não roda na marca da placa; data = sem FPS de referência */
  missing: 'gpu' | 'vendor' | 'data' | null
  /** o port recomendado para este PC (quando o PortWatch não tem testes com a placa em nenhum port) */
  recommended: boolean
}

export interface ProviderInfo {
  id: string
  name: string
  description: string
  repo: string
  /** onde estão as releases: "GitHub" ou o servidor (ex.: git.exemplo.com) */
  site: string
  /** usando um repositório reserva: lugar do principal, que não carregou ou não tem versão; null = no principal */
  fallbackFrom: string | null
  installed: { tag: string; name: string; publishedAt: string; prerelease: boolean } | null
  /** todas as versões (a tela filtra pre-release pela caixa) */
  versions: ProviderVersion[]
  /** mais nova visível, respeitando a caixa de pre-release */
  latestTag: string | null
  updateAvailable: boolean
  task: ProviderTask | null
  /** nomes dos botões de jogar (um só = "Jogar") */
  playOptions: string[]
  /** erro da última ação (instalar, jogar, remover) */
  error: string | null
  /** erro ao consultar o GitHub */
  releasesError: string | null
  /** consultando as releases deste provider agora */
  fetching: boolean
  /** quando as versões foram consultadas (ms); null = nunca */
  checkedAt: number | null
  /** o providers.json declara a pasta de saves deste port */
  hasSaves: boolean
  /** o providers.json declara o settings.ini (gráficos) deste port */
  hasGraphics: boolean
  /** recomendado pelo desenvolvedor do Ignite (port sem dados no PortWatch) */
  devPick: boolean
  /** muda quando o ícone do port (do repositório) muda; null = sem ícone ainda: a inicial do nome */
  iconKey: string | null
  /** null = o PortWatch não acompanha este port, ou os dados ainda não chegaram */
  portwatch: PortwatchStats | null
  /** null = o actiVIty não tem este port, ou os dados ainda não chegaram */
  activity: ActivityStats | null
  /** OptiScaler neste port; null = o providers.json não o oferece para ele */
  optiscaler: OptiScalerInfo | null
}

/** O OptiScaler (github.com/optiscaler/OptiScaler) ao lado do executável de um port. */
export interface OptiScalerInfo {
  /** versão que o launcher pôs; null = não foi o launcher que instalou */
  installedTag: string | null
  /** há um OptiScaler.ini ao lado do executável que o launcher não pôs: instalado à mão */
  manual: boolean
  /** release mais nova com o pacote; null = ainda não consultada */
  latestTag: string | null
  /** tamanho do pacote da mais nova; null = não se sabe */
  size: number | null
  /** o launcher instalou e há versão mais nova */
  updateAvailable: boolean
}

/** Resumo de uma pasta de saves. */
/** Where the game was in the most recent save, read from the slot header (file "1" in SARC…/vN). */
export interface SavePoint {
  /** mission name as the game shows it, without the leading "(Autosave)" part */
  title: string
  /** the game wrote "(…)" before the name: autosave */
  auto: boolean
  /** when the game made the save (ms); null = header without a valid date */
  savedAt: number | null
  /** game completion (0–100) the game stores with the save; null = not found */
  progress: number | null
}

export interface SaveSummary {
  files: number
  size: number
  /** última alteração (ms) */
  modifiedAt: number | null
  /** null = no save slot with a readable header */
  point: SavePoint | null
}

/** Por que a cópia foi guardada. */
export type SaveReason = 'manual' | 'update' | 'rollback' | 'remove' | 'restore'

/** Cópia guardada dos saves de um port, numa versão. */
export interface SaveCopy extends SaveSummary {
  /** "<id do port>/<pasta>" */
  key: string
  portId: string
  portName: string
  /** versão do port quando os saves foram guardados */
  tag: string | null
  createdAt: number
  reason: SaveReason
  /** ex.: "antes de voltar para v1.0.0" */
  note: string
}

/** Saves atuais de outro port instalado. */
export interface SaveSource extends SaveSummary {
  portId: string
  portName: string
  tag: string | null
}

/** Tudo o que a aba Saves de um port mostra. */
export interface SavesOverview {
  /** pasta de saves relativa à pasta do port; null = não declarada */
  path: string | null
  /** saves atuais deste port; null = ainda não há */
  current: SaveSummary | null
  /** outros ports instalados que têm saves */
  others: SaveSource[]
  /** cópias guardadas (de todos os ports), mais nova primeiro */
  copies: SaveCopy[]
}

/** De onde trazer saves: os atuais de outro port ou uma cópia guardada. */
export type SaveFrom = { port: string } | { copy: string }

/** Uma opção de gráficos como o settings.ini do port a descreve (os valores vêm do próprio port). */
export interface GraphicsOption {
  key: string
  /** picture = efeito lido no código do jogo; untested = o jogo lê, efeito neste PC não conhecido */
  section: 'picture' | 'untested'
  /** nome que o port dá (em inglês, como no arquivo) */
  label: string
  about: string
  /** valores que o port aceita, além de "default" */
  values: string[]
  /** números seguidos que o port aceita ("0 to 100"); null = só a lista */
  range: { min: number; max: number } | null
  /**
   * guardada no launcher do próprio port (o launcher.ini do Clancy Launcher), de onde o Jogar a grava a cada
   * vez: trocar aqui troca lá. `value` é o que o jogo vai usar ('' = sem uso agora); sem `values`, só se vê
   */
  launcher?: boolean
  /** valor no arquivo agora; "default" = o do port */
  value: string
}

/** Opção do perfil que não entrou num port: ele não tem a opção, ou não aceita o valor. */
export interface GraphicsSkip {
  key: string
  value: string
  /**
   * missing = o port não tem; value = não aceita o valor; launcher = o launcher do port não deixa agora;
   * optiscaler = frame generation, que fica desligado no port enquanto o OptiScaler estiver nele
   */
  reason: 'missing' | 'value' | 'launcher' | 'optiscaler'
  /** nome da opção (no port, ou no port de onde veio o perfil quando este não a tem) */
  label?: string
}

/** O perfil de gráficos global: as configurações de um port guardadas no launcher. */
export interface GraphicsProfileInfo {
  fromId: string
  fromName: string
  savedAt: number
  /** quantas opções */
  count: number
}

/** Tudo o que a aba Gráficos de um port mostra. */
export interface GraphicsOverview {
  /** settings.ini para mostrar (relativo à pasta do port ou com %APPDATA%) */
  path: string
  /** false = o port ainda não criou o arquivo (precisa abrir o jogo uma vez) */
  exists: boolean
  options: GraphicsOption[]
  /** o que o perfil global faria aqui: opções que mudariam e as que ficariam de fora; null = sem perfil */
  profile: { changes: number; skipped: GraphicsSkip[] } | null
  /** o Jogar deste port regrava parte do settings.ini (o Clancy, a partir do launcher.ini dele) */
  rewrittenOnPlay: boolean
}

/** Resultado de aplicar o perfil num port. */
export interface GraphicsApplyResult {
  /** opções do perfil que o port tem com valor aceito */
  applied: number
  /** quantas mudaram de fato */
  changed: number
  skipped: GraphicsSkip[]
}

/** Uma versão com o texto da release (changelog). Vem sob demanda: não vai no estado. */
export interface ReleaseNote {
  tag: string
  name: string
  publishedAt: string
  prerelease: boolean
  /** markdown do GitHub; a tela mostra como texto formatado, sem HTML */
  notes: string
}

export interface ProvidersState {
  list: ProviderInfo[]
  selected: string | null
  /** port picked while the game downloads: installed by itself once the game is ready; null = none */
  queued: string | null
  showPrerelease: boolean
  /** pasta onde os ports são instalados */
  portsDir: string
  /** false = ainda não perguntou (vai perguntar no primeiro Instalar) */
  portsDirChosen: boolean
  checking: boolean
  /** quando terminou a última verificação de versões (ms); null = ainda não verificou */
  lastCheckAt: number | null
  /** intervalo da verificação automática com a tela de ports à vista (ms) */
  autoCheckMs: number
  /** providers.json com erro */
  configError: string | null
  /** placa de vídeo deste PC como o PortWatch (ou, sem ele, o actiVIty) escreve; null = não reconhecida ou ainda lendo */
  pcGpu: string | null
  /** estimador do PortWatch com as peças deste PC; null = dados do PortWatch não carregaram */
  portwatchUrl: string | null
  /** perfil de gráficos global; null = nenhum guardado */
  graphicsProfile: GraphicsProfileInfo | null
  /** aplica o perfil global em todo port antes de jogar */
  graphicsAuto: boolean
}

/** The multiplayer mods in the Servers screen. Each one is a separate program. */
export type MultiplayerId = 'fastermp' | 'vimp' | 'leonidamp' | 'americasm'

/** Who can join: anyone, only approved players, who has the password, or who signs in to the mod's account. */
export type ServerAccess = 'open' | 'whitelist' | 'password' | 'account'

/** A public server. Name, description and tags come from whoever runs it: plain text only. */
export interface GameServer {
  /** the mod, ":" and the server's id in that mod's list */
  id: string
  mod: MultiplayerId
  name: string
  description: string
  players: number
  maxPlayers: number
  /** the mod is still checking the number of players, so it does not count in the order */
  playersInReview: boolean
  tags: string[]
  access: ServerAccess
  /** version or build the server runs */
  version: string | null
  /** run by the mod's own team */
  official: boolean
}

export interface Multiplayer {
  id: MultiplayerId
  name: string
  /** its program is on this PC */
  installed: boolean
  /** its program can be opened straight on a server; if not, the player picks the server there */
  direct: boolean
}

/** What the Servers screen shows. */
export interface ServerList {
  /** the ones with players first */
  servers: GameServer[]
  /** when the lists were read (ms); null = never */
  checkedAt: number | null
  /** which lists could not be read now; `servers` keeps what was read before */
  error: string | null
  mods: Multiplayer[]
}

/** Atualização do próprio launcher (releases do GitHub). */
export interface AppUpdateState {
  /** versão em uso */
  current: string
  /**
   * off: build de desenvolvimento (só o portable se atualiza); idle: em dia ou ainda não conferiu;
   * downloading: baixando a nova; ready: baixada, aplica ao reiniciar; error: falhou (ver `error`)
   */
  status: 'off' | 'idle' | 'checking' | 'downloading' | 'ready' | 'error'
  /** versão nova encontrada (sem "v") */
  version: string | null
  /** 0..1 durante o download */
  fraction: number | null
  error: string | null
  /** última consulta às releases (ms) */
  checkedAt: number | null
  /** primeira consulta depois de abrir: se achar versão nova, baixa e reinicia sozinho */
  auto: boolean
  /** esta abertura veio de uma atualização: versão anterior */
  updatedFrom: string | null
}

export interface LauncherState {
  phase: Phase
  gameName: string
  tagline: string
  installDir: string
  progress: ProgressInfo | null
  steps: StepInfo[]
  error: string | null
  /** limite de download em KiB/s; 0 = sem limite */
  speedLimitKiB: number
  videoCredit: { label: string; url: string | null }
  /** nome do executável procurado em "Já tenho o jogo" */
  executableName: string
  /** jogo veio de uma pasta existente (sem download) */
  adopted: boolean
  /** sem link do jogo, ou jogo pronto sem conseguir ler o plano: o que há de errado com ele (onde procurou, erro de leitura); senão null */
  planProblem: string | null
  /** tamanho do download: exato (torrent ou xl do magnet) ou estimado (game.config) */
  size: { bytes: number; exact: boolean } | null
  verify: VerifyState
  providers: ProvidersState
  /** idioma da tela agora */
  locale: Locale
  /** escolha nos Ajustes ('auto' = segue o Windows) */
  localePref: LocalePref
  /** idioma que o Windows indica (mostrado em "Automático (...)") */
  systemLocale: Locale
  appUpdate: AppUpdateState
  /** mostra o convite para apoiar o projeto ao abrir; "não exibir mais" vale até o Ignite mudar de versão (desligado nos testes) */
  supportPopup: boolean
  /** Jogar fecha o Ignite em vez de minimizar (Configurações; desmarcado por padrão) */
  closeOnPlay: boolean
  /** Play forces the Ultimate Edition and the Vice City Pack on in any port (Settings; off by default) */
  forceAddons: boolean
}

/** Estado do jogo (DownloadManager); o main junta os providers antes de enviar. */
export type GameState = Omit<LauncherState, 'providers' | 'locale' | 'localePref' | 'systemLocale' | 'appUpdate' | 'supportPopup' | 'closeOnPlay' | 'forceAddons'>

export interface DiskInfo {
  dir: string
  freeBytes: number
  totalBytes: number
}

/** Canais invoke: renderer → main. */
export interface InvokeMap {
  'state:get': { args: []; ret: LauncherState }
  'download:start': { args: []; ret: void }
  'download:pause': { args: []; ret: void }
  'download:resume': { args: []; ret: void }
  'download:cancel': { args: []; ret: void }
  'download:chooseDir': { args: []; ret: string | null }
  'download:setSpeedLimit': { args: [kib: number]; ret: void }
  /** space on the disk of the game folder; null = could not be measured */
  'download:disk': { args: []; ret: DiskInfo | null }
  /** option = qual forma de jogar do provider (índice em playOptions) */
  'game:play': { args: [option?: number]; ret: void }
  /** "Já tenho o jogo": escolhe a pasta com o executável e pula o download */
  'game:locate': { args: []; ret: string | null }
  /** desvincula a instalação atual (não apaga arquivos) */
  'game:forget': { args: []; ret: void }
  'game:openFolder': { args: []; ret: void }
  /** confere cada pedaço dos arquivos do jogo com o .torrent */
  'game:verify': { args: []; ret: void }
  'game:verifyCancel': { args: []; ret: void }
  /** baixa de novo só o que a verificação achou errado e roda de novo os passos de instalação */
  'game:repair': { args: []; ret: void }
  'window:minimize': { args: []; ret: void }
  /** alterna maximizar/restaurar */
  'window:maximize': { args: []; ret: void }
  'window:close': { args: []; ret: void }
  'shell:openCredit': { args: []; ret: void }
  'settings:setLocale': { args: [pref: LocalePref]; ret: void }
  /** Jogar fecha o Ignite (true) ou só minimiza (false) */
  'settings:setCloseOnPlay': { args: [on: boolean]; ret: void }
  /** Play forces the Ultimate Edition and the Vice City Pack on */
  'settings:setForceAddons': { args: [on: boolean]; ret: void }
  /** hides the support popup until Ignite is updated to another version */
  'settings:setSupportHidden': { args: [hidden: boolean]; ret: void }
  'provider:select': { args: [id: string]; ret: void }
  /** picks the port to install once the game is ready (null = none); asks for the ports folder the first time */
  'provider:queue': { args: [id: string | null]; ret: void }
  /** instala a versão `tag` (null = mais nova visível); também serve para atualizar */
  'provider:install': { args: [id: string, tag: string | null]; ret: void }
  'provider:cancel': { args: [id: string]; ret: void }
  'provider:uninstall': { args: [id: string]; ret: void }
  'provider:openFolder': { args: [id: string]; ret: void }
  /** baixa o OptiScaler mais novo e põe ao lado do executável do port (também atualiza) */
  'optiscaler:install': { args: [id: string]; ret: void }
  /** apaga do port o que o launcher pôs do OptiScaler */
  'optiscaler:remove': { args: [id: string]; ret: void }
  'provider:check': { args: []; ret: void }
  /** a tela de ports está à vista: liga/desliga a verificação automática de versões */
  'provider:watch': { args: [on: boolean]; ret: void }
  'provider:setPrerelease': { args: [show: boolean]; ret: void }
  /** changelog das versões do provider (mais nova primeiro); consulta o GitHub se ainda não tiver */
  'provider:notes': { args: [id: string]; ret: ReleaseNote[] }
  /** abre no navegador a página da release (tag) ou do repositório (null); só github.com */
  'provider:openPage': { args: [id: string, tag: string | null]; ret: void }
  /** link de um changelog: abre no navegador do sistema, só https */
  'shell:openLink': { args: [url: string]; ret: void }
  'ports:chooseDir': { args: []; ret: string | null }
  'ports:openDir': { args: []; ret: void }
  'saves:overview': { args: [id: string]; ret: SavesOverview }
  /** abre a pasta de saves do port no Explorer */
  'saves:open': { args: [id: string]; ret: void }
  /** guarda uma cópia dos saves atuais do port */
  'saves:backup': { args: [id: string]; ret: SaveCopy | null }
  /** troca os saves do port pelos de outro port ou de uma cópia (guarda os atuais antes) */
  'saves:restore': { args: [id: string, from: SaveFrom]; ret: SaveCopy | null }
  /** escolhe uma pasta (port instalado fora do launcher, ou a de saves) e traz os saves dela; null = cancelou */
  'saves:importFolder': { args: [id: string]; ret: { from: string; saved: SaveCopy | null } | null }
  'saves:deleteCopy': { args: [key: string]; ret: void }
  /** abre a pasta onde ficam as cópias */
  'saves:openCopies': { args: []; ret: void }
  'graphics:overview': { args: [id: string]; ret: GraphicsOverview }
  /** o ícone do port como data URL (null = ainda sem) */
  'port:icon': { args: [id: string]; ret: string | null }
  /** troca uma opção no settings.ini do port (só valores que ele aceita) */
  'graphics:set': { args: [id: string, key: string, value: string]; ret: GraphicsOverview }
  /** guarda as configurações do port como o perfil global */
  'graphics:saveProfile': { args: [id: string]; ret: GraphicsProfileInfo }
  /** aplica o perfil global no port */
  'graphics:applyProfile': { args: [id: string]; ret: GraphicsApplyResult }
  'graphics:setAuto': { args: [on: boolean]; ret: void }
  /** abre o settings.ini do port no editor padrão */
  'graphics:openFile': { args: [id: string]; ret: void }
  /** public servers of every mod; read from their sites when the screen opens (at most once a minute) or on refresh */
  'servers:list': { args: [refresh: boolean]; ret: ServerList }
  /** opens the server's mod, which joins it */
  'servers:join': { args: [id: string]; ret: void }
  /** the mod's website, or its download page, in the browser */
  'servers:openPage': { args: [mod: MultiplayerId, page: 'site' | 'download']; ret: void }
  /** confere agora se há versão nova do launcher (e baixa, se houver) */
  'update:check': { args: []; ret: void }
  /** fecha o launcher, troca os arquivos pela versão baixada e abre de novo */
  'update:apply': { args: []; ret: void }
  /** abre no navegador a página da release nova (ou da lista de releases) */
  'update:openPage': { args: []; ret: void }
}

/** Canais de evento: main → renderer. */
export interface EventMap {
  'state:changed': LauncherState
  'download:progress': ProgressInfo
}

export type InvokeChannel = keyof InvokeMap
export type EventChannel = keyof EventMap

export const INVOKE_CHANNELS: readonly InvokeChannel[] = [
  'state:get',
  'download:start',
  'download:pause',
  'download:resume',
  'download:cancel',
  'download:chooseDir',
  'download:setSpeedLimit',
  'download:disk',
  'game:play',
  'game:locate',
  'game:forget',
  'game:openFolder',
  'game:verify',
  'game:verifyCancel',
  'game:repair',
  'window:minimize',
  'window:maximize',
  'window:close',
  'shell:openCredit',
  'settings:setLocale',
  'settings:setCloseOnPlay',
  'settings:setForceAddons',
  'settings:setSupportHidden',
  'provider:select',
  'provider:queue',
  'provider:install',
  'provider:cancel',
  'provider:uninstall',
  'provider:openFolder',
  'optiscaler:install',
  'optiscaler:remove',
  'provider:check',
  'provider:watch',
  'provider:setPrerelease',
  'provider:notes',
  'provider:openPage',
  'shell:openLink',
  'ports:chooseDir',
  'ports:openDir',
  'saves:overview',
  'saves:open',
  'saves:backup',
  'saves:restore',
  'saves:importFolder',
  'saves:deleteCopy',
  'saves:openCopies',
  'graphics:overview',
  'port:icon',
  'graphics:set',
  'graphics:saveProfile',
  'graphics:applyProfile',
  'graphics:setAuto',
  'graphics:openFile',
  'servers:list',
  'servers:join',
  'servers:openPage',
  'update:check',
  'update:apply',
  'update:openPage'
] as const

export interface LauncherAPI {
  invoke<C extends InvokeChannel>(
    channel: C,
    ...args: InvokeMap[C]['args']
  ): Promise<Result<InvokeMap[C]['ret']>>
  on<C extends EventChannel>(channel: C, cb: (payload: EventMap[C]) => void): () => void
}
