/**
 * Formato do providers.json (ver resources/providers/LEIA-ME.md).
 * Funções puras: lê, valida e expande os marcadores de caminho. Sem Electron aqui (testável no Vitest).
 */

/** Grava chaves num arquivo "chave = valor" (ex.: game_dir no launcher.ini do port), sem mexer no resto. */
export interface IniEdit {
  /** arquivo; aceita marcadores. Criado se não existir. */
  file: string
  /** chave → valor; os valores aceitam marcadores ({game} = pasta do jogo) */
  set: Record<string, string>
}

/** Um passo: executar .exe, .bat/.cmd ou .ps1 (`run`) ou, em setup/beforePlay, gravar um .ini (`ini`). */
export interface ProviderAction {
  /** arquivo a executar; aceita marcadores {game} {exe} {port} {ports}. Vazio quando o passo é `ini`. */
  run: string
  /** em vez de executar algo, grava chaves num arquivo .ini */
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
}

export interface ProviderConfig {
  id: string
  name: string
  description: string
  /** repositório do GitHub "dono/nome"; as versões são as releases dele */
  repo: string
  /** só aparece em PCs com essa placa de vídeo ("nvidia" ou "amd"); null = aparece sempre */
  gpu: 'nvidia' | 'amd' | null
  /** arquivo da release na primeira instalação (curinga * e ?); padrão: o primeiro .zip */
  asset: string
  /** arquivo usado quando já está instalado (ex.: o ...-UPDATE.zip); null = sempre `asset` */
  updateAsset: string | null
  /** arquivos/pastas que uma atualização nunca sobrescreve se já existirem (saves, configurações) */
  preserve: string[]
  /** pasta dos saves, dentro da pasta do port (começa com {port}); null = não declarada */
  saves: string | null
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
}

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

function fail(where: string, msg: string): never {
  throw new Error(`providers.json: ${where}: ${msg}`)
}

function str(v: unknown, where: string, required: boolean): string | null {
  if (v === undefined || v === null || v === '') {
    if (required) fail(where, 'obrigatório')
    return null
  }
  if (typeof v !== 'string') fail(where, 'precisa ser texto')
  return v
}

/** Aceita uma ação ou uma lista delas ("setup": [ ... ]). */
function parseActions(v: unknown, where: string, required: boolean): ProviderAction[] {
  if (v === undefined || v === null) {
    if (required) fail(where, 'obrigatório')
    return []
  }
  const list = Array.isArray(v) ? v : [v]
  if (list.length === 0 && required) fail(where, 'precisa ter pelo menos uma ação')
  const actions = list.map((x, i) => parseAction(x, Array.isArray(v) ? `${where}[${i}]` : where, !where.endsWith('.play')))
  if (where.endsWith('.play') && actions.length > 1 && actions.some((a) => !a.label)) {
    fail(where, 'com mais de uma forma de jogar, cada uma precisa de "label"')
  }
  return actions
}

function parseIni(v: unknown, set: unknown, where: string): IniEdit {
  const file = str(v, `${where}.ini`, true)!
  if (typeof set !== 'object' || set === null || Array.isArray(set) || Object.keys(set).length === 0)
    fail(`${where}.set`, 'precisa ser objeto { "chave": "valor" } com pelo menos uma chave')
  for (const [k, x] of Object.entries(set as object)) {
    if (!/^[A-Za-z0-9_.-]+$/.test(k)) fail(`${where}.set`, `chave inválida "${k}"`)
    if (typeof x !== 'string') fail(`${where}.set.${k}`, 'precisa ser texto')
  }
  return { file, set: set as Record<string, string> }
}

function parseAction(v: unknown, where: string, allowIni: boolean): ProviderAction {
  // atalho: "play": "{port}\\jogar.bat"
  if (typeof v === 'string') v = { run: v }
  if (typeof v !== 'object' || Array.isArray(v)) fail(where, 'precisa ser texto ou objeto { "run": ... }')
  const o = v as Record<string, unknown>
  if (o.ini !== undefined && !allowIni) fail(`${where}.ini`, 'só vale em setup e beforePlay')
  if (o.ini !== undefined && o.run !== undefined) fail(where, 'use "run" ou "ini", não os dois')
  const ini = o.ini !== undefined ? parseIni(o.ini, o.set, where) : null
  const run = ini ? '' : str(o.run, `${where}.run`, true)!
  const args = o.args ?? []
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) fail(`${where}.args`, 'precisa ser lista de textos')
  const env = o.env ?? {}
  if (typeof env !== 'object' || Array.isArray(env) || Object.values(env as object).some((x) => typeof x !== 'string'))
    fail(`${where}.env`, 'precisa ser objeto { "NOME": "valor" }')
  for (const k of ['console', 'admin', 'optional', 'once'] as const) {
    if (o[k] !== undefined && typeof o[k] !== 'boolean') fail(`${where}.${k}`, 'precisa ser true ou false')
  }
  return {
    run,
    ini,
    args: args as string[],
    cwd: str(o.cwd, `${where}.cwd`, false),
    console: o.console === true,
    env: env as Record<string, string>,
    label: str(o.label, `${where}.label`, false) ?? '',
    admin: o.admin === true,
    optional: o.optional === true,
    once: o.once === true,
    gpu: parseGpu(o.gpu, `${where}.gpu`)
  }
}

function parseGpu(v: unknown, where: string): 'nvidia' | 'amd' | null {
  if (v === undefined || v === null || v === '') return null
  if (v !== 'nvidia' && v !== 'amd') fail(where, 'use "nvidia" ou "amd"')
  return v
}

function parsePreserve(v: unknown, where: string): string[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) fail(where, 'precisa ser lista de caminhos (texto)')
  return (v as string[]).map((x) => x.trim().replaceAll('\\', '/').replace(/^\.?\/+|\/+$/g, ''))
}

/** Pasta de saves: sempre dentro da pasta do port (trazer saves apaga o conteúdo dela). */
function parseSaves(v: unknown, where: string): string | null {
  const s = str(v, where, false)
  if (s === null) return null
  const norm = s.trim().replaceAll('\\', '/').replace(/\/+$/, '')
  if (!/^\{port\}\/[^{}]+$/.test(norm) || norm.split('/').includes('..')) fail(where, 'precisa ser uma pasta dentro do port, começando com {port}/ (ex.: "{port}/data/saves")')
  return norm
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
    const hint = /escape|escaped/i.test(msg) ? ' Nos caminhos, use \\\\ (barra dobrada) ou /.' : ''
    throw new Error(`providers.json não é um JSON válido: ${msg}.${hint}`)
  }
  const list = Array.isArray(data) ? data : (data as { providers?: unknown })?.providers
  if (!Array.isArray(list)) fail('raiz', 'esperava { "providers": [ ... ] }')
  const seen = new Set<string>()
  return list.map((raw, i) => {
    const where = `providers[${i}]`
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail(where, 'precisa ser objeto')
    const o = raw as Record<string, unknown>
    const id = str(o.id, `${where}.id`, true)!
    if (!ID_RE.test(id)) fail(`${where}.id`, 'use só letras minúsculas, números e hífen (ex.: "provider-1")')
    if (seen.has(id)) fail(`${where}.id`, `"${id}" repetido`)
    seen.add(id)
    const w = `provider "${id}"`
    const repo = str(o.repo, `${w}.repo`, true)!.trim()
    if (!REPO_RE.test(repo)) fail(`${w}.repo`, 'use "dono/repositorio", como na URL do GitHub')
    return {
      id,
      name: str(o.name, `${w}.name`, true)!,
      description: str(o.description, `${w}.description`, false) ?? '',
      repo,
      gpu: parseGpu(o.gpu, `${w}.gpu`),
      asset: str(o.asset, `${w}.asset`, false) ?? '*.zip',
      updateAsset: str(o.updateAsset, `${w}.updateAsset`, false),
      preserve: parsePreserve(o.preserve, `${w}.preserve`),
      saves: parseSaves(o.saves, `${w}.saves`),
      setup: parseActions(o.setup, `${w}.setup`, false),
      beforePlay: parseActions(o.beforePlay, `${w}.beforePlay`, false),
      play: parseActions(o.play, `${w}.play`, true)
    }
  })
}

/** Troca {game} {exe} {port} {ports}; marcador desconhecido é erro (evita caminho errado silencioso). */
export function expandTokens(value: string, ctx: TokenContext): string {
  return value.replace(/\{([a-z]+)\}/g, (_m, key: string) => {
    if (!(key in ctx)) throw new Error(`providers.json: marcador desconhecido {${key}} em "${value}"`)
    return ctx[key as keyof TokenContext]
  })
}

export function expandAction(a: ProviderAction, ctx: TokenContext): ProviderAction {
  return {
    run: a.run ? expandTokens(a.run, ctx) : '',
    ini: a.ini ? { file: expandTokens(a.ini.file, ctx), set: Object.fromEntries(Object.entries(a.ini.set).map(([k, v]) => [k, expandTokens(v, ctx)])) } : null,
    args: a.args.map((x) => expandTokens(x, ctx)),
    cwd: a.cwd ? expandTokens(a.cwd, ctx) : null,
    console: a.console,
    env: Object.fromEntries(Object.entries(a.env).map(([k, v]) => [k, expandTokens(v, ctx)])),
    label: a.label,
    admin: a.admin,
    optional: a.optional,
    once: a.once,
    gpu: a.gpu
  }
}
