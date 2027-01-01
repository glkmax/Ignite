/**
 * Formato do providers.json (ver resources/providers/LEIA-ME.md).
 * Funções puras: lê, valida e expande os marcadores de caminho. Sem Electron aqui (testável no Vitest).
 */
import { getLocale, LOCALES, t, type Locale } from '../../shared/i18n'

/**
 * Grava chaves num arquivo de configuração do port, sem mexer no resto: "chave = valor" (`ini`, ex.:
 * game_dir no launcher.ini) ou JSON (`json`, chave com pontos = objeto dentro de objeto, ex.: paths.gameDir).
 */
export interface IniEdit {
  format: 'ini' | 'json' | 'text'
  /** arquivo; aceita marcadores. Criado se não existir. */
  file: string
  /** chave → valor; os valores aceitam marcadores ({game} = pasta do jogo) */
  set: Record<string, string>
  /** `text` only: the whole file content (accepts placeholders), e.g. a game-dir.txt holding just {game} */
  content?: string
  /** the step is skipped while this file or folder exists */
  unless?: string
}

/** Um passo: executar .exe, .bat/.cmd ou .ps1 (`run`) ou, em setup/beforePlay, gravar um .ini, .json ou texto (`ini`/`json`/`text`). */
export interface ProviderAction {
  /** arquivo a executar; aceita marcadores {game} {exe} {port} {ports}. Vazio quando o passo é `ini`/`json`. */
  run: string
  /** em vez de executar algo, grava chaves num arquivo .ini ou .json */
  ini: IniEdit | null
  args: string[]
  /** pasta de trabalho; padrão = pasta do arquivo em `run` */
  cwd: string | null
  /** mostra a janela de console (útil para .bat interativo); padrão false */
  console: boolean
  /** variáveis de ambiente extras */
  env: Record<string, string>
  /** nome do botão quando o provider tem mais de uma forma de jogar */
  label: string
  /** pede permissão de administrador (janela UAC do Windows) */
  admin: boolean
  /** setup: se falhar (ou o UAC for recusado), segue em frente em vez de interromper a instalação */
  optional: boolean
  /** setup: roda só na primeira instalação, não nas atualizações */
  once: boolean
  /** setup/beforePlay: roda só com essa placa de vídeo ("nvidia" ou "amd"); null = sempre */
  gpu: 'nvidia' | 'amd' | null
  /**
   * play: inicia como o PLAY do Clancy Launcher (ver clancy.ts): lê {port}/launcher.ini, grava as
   * configurações do jogo e passa as variáveis CLANCY_*. Valor = console ("series-x", "series-s")
   * ou "ini" para usar o do launcher.ini. null = ação comum.
   */
  clancy: 'series-x' | 'series-s' | 'ini' | null
}

/** Onde ficam as releases: GitHub ou um servidor Gitea/Forgejo (API compatível). */
export interface RepoSource {
  kind: 'github' | 'gitea'
  /** https://servidor (sem barra no fim) */
  origin: string
  /** "dono/nome" */
  path: string
  /** página do repositório (origin + path) */
  web: string
}

export interface RepoRef {
  /** identifica o repositório: "dono/nome" no GitHub; "servidor/dono/nome" fora dele */
  key: string
  source: RepoSource
}

export interface ProviderConfig {
  id: string
  name: string
  description: string
  /** repositório principal (o primeiro da lista) */
  repo: string
  source: RepoSource
  /** principal + reservas, em ordem: a reserva vale quando o anterior não carrega ou não tem versão do port */
  sources: RepoRef[]
  /** só aparece em PCs com essa placa de vídeo ("nvidia" ou "amd"); null = aparece sempre */
  gpu: 'nvidia' | 'amd' | null
  /**
   * recomendado por quem mantém o Ignite: vale para port que o PortWatch não acompanha (lá não há FPS
   * para comparar). Selo próprio, ao lado do "Recomendado" do PortWatch, que continua valendo.
   */
  devPick: boolean
  /**
   * id do build no PortWatch e no actiVIty, para quando o repositório não basta: o site esconde o repositório
   * (link de servidor que ele bloqueia) ou ainda guarda um endereço antigo. null = acha só pelo repositório.
   */
  portwatch: string | null
  activity: string | null
  /**
   * ícone do port: caminho de uma imagem dentro do repositório principal (.png, .jpg, .webp, .gif, .ico);
   * null = o avatar do dono do repositório no GitHub
   */
  icon: string | null
  /** arquivo da release na primeira instalação (curinga * e ?); padrão: o primeiro .zip */
  asset: string
  /** arquivo usado quando já está instalado (ex.: o ...-UPDATE.zip); null = sempre `asset` */
  updateAsset: string | null
  /** arquivos/pastas que uma atualização nunca sobrescreve se já existirem (saves, configurações) */
  preserve: string[]
  /**
   * pasta dos saves: dentro da pasta do port ({port}/…) ou a que o port usa no AppData do Windows
   * ({appdata}/… ou {localappdata}/…, com pelo menos duas pastas abaixo); null = não declarada
   */
  saves: string | null
  /**
   * pastas ao lado da de saves que fazem parte do save e andam junto dela em cópias e ao trazer saves
   * (ex.: "storage" no MiniXS: saves\ e storage\ juntos em <TitleId>\). Só nomes de pasta.
   */
  savesWith: string[]
  /**
   * settings.ini dos gráficos (data/<TitleId>/settings.ini), com as mesmas raízes da pasta de saves;
   * null = não declarado (sem a aba Gráficos nem o perfil global)
   */
  graphics: string | null
  /**
   * pasta do executável do port, relativa à pasta dele ("" = a própria), onde o launcher põe o OptiScaler
   * quando o jogador o habilita; null = o port não oferece OptiScaler
   */
  optiscaler: string | null
  /** roda em ordem depois de cada instalação/atualização (vazio = nada) */
  setup: ProviderAction[]
  /** roda em ordem, esperando terminar, toda vez antes de Jogar (ex.: reapontar a pasta do jogo) */
  beforePlay: ProviderAction[]
  /** formas de jogar; mais de uma vira um botão para cada */
  play: ProviderAction[]
}

export interface TokenContext {
  /** pasta do jogo */
  game: string
  /** executável do jogo */
  exe: string
  /** pasta onde este provider foi instalado (<pasta dos ports>/<id>) */
  port: string
  /** pasta dos ports */
  ports: string
  /** %APPDATA% (AppData\Roaming) */
  appdata: string
  /** %LOCALAPPDATA% (AppData\Local) */
  localappdata: string
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/**
 * "dono/nome" = GitHub. Endereço completo (https://servidor/dono/nome, pode terminar em /releases)
 * = GitHub se o servidor for github.com, senão Gitea/Forgejo. http só para 127.0.0.1 (testes).
 */
export function parseRepo(value: string): { key: string; source: RepoSource } | null {
  const v = value.trim()
  if (REPO_RE.test(v)) return { key: v, source: { kind: 'github', origin: 'https://github.com', path: v, web: `https://github.com/${v}` } }
  let u: URL
  try {
    u = new URL(v)
  } catch {
    return null
  }
  const local = u.hostname === '127.0.0.1' || u.hostname === 'localhost'
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null
  if (u.username || u.password || u.search || u.hash) return null
  const path = u.pathname
    .replace(/\/+$/, '')
    .replace(/\/releases$/, '')
    .replace(/\.git$/, '')
    .replace(/^\/+/, '')
  if (!REPO_RE.test(path)) return null
  const github = u.hostname.toLowerCase() === 'github.com'
  return {
    key: github ? path : `${u.host}/${path}`,
    source: { kind: github ? 'github' : 'gitea', origin: u.origin, path, web: `${u.origin}/${path}` }
  }
}
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

function fail(where: string, msg: string): never {
  throw new Error(`providers.json: ${where}: ${msg}`)
}

function str(v: unknown, where: string, required: boolean): string | null {
  if (v === undefined || v === null || v === '') {
    if (required) fail(where, t().portsConfig.config.required)
    return null
  }
  if (typeof v !== 'string') fail(where, t().portsConfig.config.mustBeText)
  return v
}

/**
 * Texto que aparece na tela (name, description, label): texto simples ou um por idioma,
 * { "en": "...", "pt-BR": "..." }. Escolhe o do idioma atual; senão o inglês; senão o primeiro.
 */
function localized(v: unknown, where: string, required: boolean): string | null {
  if (typeof v !== 'object' || v === null) return str(v, where, required)
  const m = t().portsConfig.config
  if (Array.isArray(v)) fail(where, m.localizedShape)
  const entries = Object.entries(v as Record<string, unknown>)
  if (entries.length === 0) fail(where, m.localizedEmpty)
  for (const [k, x] of entries) {
    if (!LOCALES.includes(k as Locale)) fail(where, m.localizedUnknown(k, LOCALES.map((l) => `"${l}"`).join(', ')))
    if (typeof x !== 'string') fail(`${where}.${k}`, m.mustBeText)
    if (!x.trim()) fail(`${where}.${k}`, m.localizedBlank)
  }
  const texts = v as Partial<Record<Locale, string>>
  return texts[getLocale()] ?? texts.en ?? (entries[0][1] as string)
}

/** Aceita uma ação ou uma lista delas ("setup": [ ... ]). */
function parseActions(v: unknown, where: string, required: boolean): ProviderAction[] {
  if (v === undefined || v === null) {
    if (required) fail(where, t().portsConfig.config.required)
    return []
  }
  const list = Array.isArray(v) ? v : [v]
  if (list.length === 0 && required) fail(where, t().portsConfig.config.needsOneAction)
  const actions = list.map((x, i) => parseAction(x, Array.isArray(v) ? `${where}[${i}]` : where, !where.endsWith('.play')))
  if (where.endsWith('.play') && actions.length > 1 && actions.some((a) => !a.label)) {
    fail(where, t().portsConfig.config.labelPerPlay)
  }
  return actions
}

function parseIni(format: 'ini' | 'json', v: unknown, set: unknown, where: string): IniEdit {
  const file = str(v, `${where}.${format}`, true)!
  if (typeof set !== 'object' || set === null || Array.isArray(set) || Object.keys(set).length === 0)
    fail(`${where}.set`, t().portsConfig.config.iniSetObject)
  for (const [k, x] of Object.entries(set as object)) {
    if (!/^[A-Za-z0-9_.-]+$/.test(k)) fail(`${where}.set`, t().portsConfig.config.iniBadKey(k))
    if (typeof x !== 'string') fail(`${where}.set.${k}`, t().portsConfig.config.mustBeText)
  }
  return { format, file, set: set as Record<string, string> }
}

/** `{ "text": file, "content": "…" }`: writes the whole file, for a port that reads a bare value from it. */
function parseText(v: unknown, content: unknown, where: string): IniEdit {
  const file = str(v, `${where}.text`, true)!
  if (typeof content !== 'string') fail(`${where}.content`, t().portsConfig.config.mustBeText)
  return { format: 'text', file, set: {}, content: content as string }
}

function parseAction(v: unknown, where: string, allowIni: boolean): ProviderAction {
  // atalho: "play": "{port}\\jogar.bat"
  if (typeof v === 'string') v = { run: v }
  const m = t().portsConfig.config
  if (typeof v !== 'object' || Array.isArray(v)) fail(where, m.actionShape)
  const o = v as Record<string, unknown>
  for (const k of ['ini', 'json', 'text'] as const) if (o[k] !== undefined && !allowIni) fail(`${where}.${k}`, m.iniOnlyInSetup)
  if ([o.run, o.ini, o.json, o.text].filter((x) => x !== undefined).length > 1) fail(where, m.runOrIni)
  let clancy: ProviderAction['clancy'] = null
  if (o.clancy !== undefined) {
    if (allowIni) fail(`${where}.clancy`, m.clancyOnlyInPlay)
    if (o.clancy !== 'series-x' && o.clancy !== 'series-s' && o.clancy !== 'ini') fail(`${where}.clancy`, m.clancyValue)
    clancy = o.clancy as ProviderAction['clancy']
  }
  const ini =
    o.ini !== undefined
      ? parseIni('ini', o.ini, o.set, where)
      : o.json !== undefined
        ? parseIni('json', o.json, o.set, where)
        : o.text !== undefined
          ? parseText(o.text, o.content, where)
          : null
  const unless = str(o.unless, `${where}.unless`, false)
  if (unless !== null) {
    if (!ini) fail(`${where}.unless`, m.unlessOnlyWithFile)
    ini.unless = unless
  }
  // jogar como o Clancy: o executável padrão é o clancy.exe do pacote
  const run = ini ? '' : clancy && o.run === undefined ? '{port}/bin/clancy.exe' : str(o.run, `${where}.run`, true)!
  const args = o.args ?? []
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) fail(`${where}.args`, m.textList)
  const env = o.env ?? {}
  if (typeof env !== 'object' || Array.isArray(env) || Object.values(env as object).some((x) => typeof x !== 'string'))
    fail(`${where}.env`, m.envObject)
  for (const k of ['console', 'admin', 'optional', 'once'] as const) {
    if (o[k] !== undefined && typeof o[k] !== 'boolean') fail(`${where}.${k}`, m.trueOrFalse)
  }
  return {
    run,
    ini,
    args: args as string[],
    cwd: str(o.cwd, `${where}.cwd`, false),
    console: o.console === true,
    env: env as Record<string, string>,
    label: localized(o.label, `${where}.label`, false) ?? '',
    admin: o.admin === true,
    optional: o.optional === true,
    once: o.once === true,
    gpu: parseGpu(o.gpu, `${where}.gpu`),
    clancy
  }
}

/** Id de um build no PortWatch/actiVIty, como aparece no endereço da página dele ("victory-bogdy"). */
function parseBuildId(v: unknown, where: string): string | null {
  const id = str(v, where, false)
  if (id !== null && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) fail(where, t().portsConfig.config.buildId)
  return id
}

function parseGpu(v: unknown, where: string): 'nvidia' | 'amd' | null {
  if (v === undefined || v === null || v === '') return null
  if (v !== 'nvidia' && v !== 'amd') fail(where, t().portsConfig.config.gpuValue)
  return v
}

function parsePreserve(v: unknown, where: string): string[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) fail(where, t().portsConfig.config.pathList)
  return (v as string[]).map((x) => x.trim().replaceAll('\\', '/').replace(/^\.?\/+|\/+$/g, ''))
}

/**
 * Pasta de saves: dentro da pasta do port, ou a pasta própria do port no AppData (onde ele grava fora do
 * launcher). Trazer saves apaga o conteúdo dela, então nunca a raiz do AppData nem uma pasta de primeiro nível.
 */
export const SAVES_ROOTS = ['port', 'appdata', 'localappdata'] as const

function parseSaves(v: unknown, where: string): string | null {
  const s = str(v, where, false)
  if (s === null) return null
  const norm = s.trim().replaceAll('\\', '/').replace(/\/+$/, '')
  const m = /^\{([a-z]+)\}\/([^{}]+)$/.exec(norm)
  const parts = m ? m[2].split('/') : []
  const ok =
    m && (SAVES_ROOTS as readonly string[]).includes(m[1]) && !parts.includes('..') && !parts.includes('') && (m[1] === 'port' || parts.length >= 2)
  if (!ok) fail(where, t().portsConfig.config.savesInsidePort)
  return norm
}

/** settings.ini dos gráficos: mesmas raízes e regras da pasta de saves, terminando num arquivo .ini. */
function parseIcon(v: unknown, where: string): string | null {
  const s = str(v, where, false)
  if (s === null) return null
  const norm = s.trim().replaceAll('\\', '/')
  const parts = norm.split('/')
  if (parts.includes('..') || parts.includes('') || parts.includes('.') || !/\.(png|jpe?g|webp|gif|ico)$/i.test(norm)) fail(where, t().portsConfig.config.iconFile)
  return norm
}

function parseGraphicsFile(v: unknown, where: string): string | null {
  const s = str(v, where, false)
  if (s === null) return null
  const norm = s.trim().replaceAll('\\', '/')
  const m = /^\{([a-z]+)\}\/([^{}]+)$/.exec(norm)
  const parts = m ? m[2].split('/') : []
  const ok =
    m &&
    (SAVES_ROOTS as readonly string[]).includes(m[1]) &&
    !parts.includes('..') &&
    !parts.includes('') &&
    /\.ini$/i.test(parts[parts.length - 1]) &&
    (m[1] === 'port' || parts.length >= 3)
  if (!ok) fail(where, t().portsConfig.config.graphicsFile)
  return norm
}

/** Pasta do executável dentro do port ("." ou "bin"): relativa, sem "..", sem unidade nem barra no começo. */
function parseOptiDir(v: unknown, where: string): string | null {
  const s = str(v, where, false)
  if (s === null) return null
  const norm = s.trim().replaceAll('\\', '/').replace(/^\.\/+/, '').replace(/\/+$/, '')
  if (norm === '.' || norm === '') return ''
  const parts = norm.split('/')
  if (/^[a-z]:/i.test(norm) || norm.startsWith('/') || parts.some((p) => p === '' || p === '.' || p === '..' || /[{}]/.test(p)))
    fail(where, t().portsConfig.config.optiscalerDir)
  return norm
}

/** Nomes de pasta vizinhas da de saves (sem barras); a de saves e o arquivo da cópia não valem. */
function parseSavesWith(v: unknown, saves: unknown, where: string): string[] {
  if (v === undefined) return []
  const m = t().portsConfig.config
  if (saves === undefined) fail(where, m.savesWithNeedsSaves)
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) fail(where, m.textList)
  const savesName = String(saves).replaceAll('\\', '/').replace(/\/+$/, '').split('/').pop()!.toLowerCase()
  const names = (v as string[]).map((x) => x.trim())
  for (const n of names) {
    if (!/^[A-Za-z0-9 ._-]+$/.test(n) || n === '.' || n === '..' || [savesName, 'saves', 'copia.json'].includes(n.toLowerCase()))
      fail(where, m.savesWithName(n))
  }
  return [...new Set(names)]
}

/** Curinga simples (* e ?) contra o nome do arquivo, sem diferenciar maiúsculas. */
export function matchAsset(pattern: string, name: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp('^' + escaped.replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i')
  return re.test(name)
}

/** Lê o texto do providers.json. Erro com mensagem que aponta o campo exato. */
export function parseProvidersConfig(text: string): ProviderConfig[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (err) {
    const msg = (err as Error).message
    // erro mais comum ao editar à mão: caminho do Windows com barra simples
    throw new Error(t().portsConfig.config.invalidJson(msg, /escape|escaped/i.test(msg)))
  }
  const m = t().portsConfig.config
  const list = Array.isArray(data) ? data : (data as { providers?: unknown })?.providers
  if (!Array.isArray(list)) fail(m.root, m.expectedRoot)
  const seen = new Set<string>()
  return list.map((raw, i) => {
    const where = `providers[${i}]`
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail(where, m.mustBeObject)
    const o = raw as Record<string, unknown>
    const id = str(o.id, `${where}.id`, true)!
    if (!ID_RE.test(id)) fail(`${where}.id`, m.idFormat)
    if (seen.has(id)) fail(`${where}.id`, m.idRepeated(id))
    seen.add(id)
    const w = `provider "${id}"`
    // "repo": "dono/nome" ou uma lista: o primeiro é o principal; os outros, reservas em ordem
    const rawRepos = Array.isArray(o.repo) ? o.repo : [o.repo]
    if (rawRepos.length === 0 || rawRepos.length > 5) fail(`${w}.repo`, m.repoCount)
    const sources: RepoRef[] = rawRepos.map((r, k) => {
      const at = Array.isArray(o.repo) ? `${w}.repo[${k}]` : `${w}.repo`
      const parsed = parseRepo(str(r, at, true)!)
      if (!parsed) fail(at, m.repoFormat)
      return parsed!
    })
    if (new Set(sources.map((s) => s.key.toLowerCase())).size !== sources.length) fail(`${w}.repo`, m.repoRepeated)
    return {
      id,
      name: localized(o.name, `${w}.name`, true)!,
      description: localized(o.description, `${w}.description`, false) ?? '',
      repo: sources[0].key,
      source: sources[0].source,
      sources,
      gpu: parseGpu(o.gpu, `${w}.gpu`),
      devPick: o.devPick === true,
      portwatch: parseBuildId(o.portwatch, `${w}.portwatch`),
      activity: parseBuildId(o.activity, `${w}.activity`),
      icon: parseIcon(o.icon, `${w}.icon`),
      asset: str(o.asset, `${w}.asset`, false) ?? '*.zip',
      updateAsset: str(o.updateAsset, `${w}.updateAsset`, false),
      preserve: parsePreserve(o.preserve, `${w}.preserve`),
      saves: parseSaves(o.saves, `${w}.saves`),
      savesWith: parseSavesWith(o.savesWith, o.saves, `${w}.savesWith`),
      graphics: parseGraphicsFile(o.graphics, `${w}.graphics`),
      optiscaler: parseOptiDir(o.optiscaler, `${w}.optiscaler`),
      setup: parseActions(o.setup, `${w}.setup`, false),
      beforePlay: parseActions(o.beforePlay, `${w}.beforePlay`, false),
      play: parseActions(o.play, `${w}.play`, true)
    }
  })
}

/** Troca {game} {exe} {port} {ports}; marcador desconhecido é erro (evita caminho errado silencioso). */
export function expandTokens(value: string, ctx: TokenContext): string {
  return value.replace(/\{([a-z]+)\}/g, (_m, key: string) => {
    if (!(key in ctx)) throw new Error(t().portsConfig.config.unknownToken(key, value))
    return ctx[key as keyof TokenContext]
  })
}

export function expandAction(a: ProviderAction, ctx: TokenContext): ProviderAction {
  return {
    run: a.run ? expandTokens(a.run, ctx) : '',
    ini: a.ini
      ? {
          format: a.ini.format,
          file: expandTokens(a.ini.file, ctx),
          set: Object.fromEntries(Object.entries(a.ini.set).map(([k, v]) => [k, expandTokens(v, ctx)])),
          ...(a.ini.content !== undefined ? { content: expandTokens(a.ini.content, ctx) } : {}),
          ...(a.ini.unless !== undefined ? { unless: expandTokens(a.ini.unless, ctx) } : {})
        }
      : null,
    args: a.args.map((x) => expandTokens(x, ctx)),
    cwd: a.cwd ? expandTokens(a.cwd, ctx) : null,
    console: a.console,
    env: Object.fromEntries(Object.entries(a.env).map(([k, v]) => [k, expandTokens(v, ctx)])),
    label: a.label,
    admin: a.admin,
    optional: a.optional,
    once: a.once,
    gpu: a.gpu,
    clancy: a.clancy
  }
}
