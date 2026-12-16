/**
 * Estatísticas do PortWatch (portwatch-vi.xyz) para cada port: a % na corrida e o FPS médio que os testadores
 * do Lab tiveram com a mesma placa (e, se houver testes suficientes, o mesmo processador e a mesma memória) deste PC.
 *
 * Fontes, as mesmas que o site usa e publica:
 *  - data/community.json: pontuação do Lab por build (`lab.score` = a barra da corrida, 0-100).
 *  - api/lab/samples: os testes dos últimos 30 dias, sem nome, id ou hora; uma linha por teste.
 *
 * O build do PortWatch é achado pelo repositório: o `repo` dele tem de ser um dos repositórios do provider.
 * Funções puras daqui são testadas no Vitest; fetchPortwatch() é quem vai à rede.
 */
import type { PortwatchStats, FpsStat } from '../../shared/ipc'

export const PORTWATCH = 'https://portwatch-vi.xyz'

export interface PcSpecs {
  /** nome da placa como o Windows dá (ex.: "NVIDIA GeForce RTX 5070"); null = não sei */
  gpu: string | null
  cpu: string | null
  /** GB */
  ram: number | null
}

export interface CommunityBuild {
  name?: string
  repo?: string | null
  lab?: { score?: number | null; reached?: string | null } | null
}

export interface PortwatchData {
  builds: Record<string, CommunityBuild>
  /** api/lab/samples como vem */
  samples: { gpus: string[]; cpus: string[]; builds: { id: string; modes: { off?: number[][]; on?: number[][] } }[] }
}

/** Degrau do Lab a partir do qual o teste tem FPS de jogo (none, loads, boots, menu, world, playable). */
const WORLD = 4
/** Testes com o mesmo processador e/ou a mesma memória a partir dos quais a média usa só eles ("seu setup"). */
const SAME_SETUP_MIN = 3
/** Testes com a placa deste PC para o FPS contar na recomendação. */
const RECOMMEND_MIN = 2

/** "NVIDIA GeForce RTX 4060 Laptop GPU" → "rtx 4060 laptop"; "AMD Radeon RX 7800 XT" → "rx 7800 xt". */
export function normGpu(name: string): string {
  return name
    .toLowerCase()
    .replace(/\((tm|r)\)/g, ' ')
    .replace(/\b(nvidia|geforce|amd|intel|graphics|gpu)\b/g, ' ')
    .replace(/\bradeon\s+(?=rx\b)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "AMD Ryzen 7 5800X3D 8-Core Processor" → "ryzen 7 5800x3d"; "13th Gen Intel(R) Core(TM) i7-13700K" → "core i7-13700k". */
export function normCpu(name: string): string {
  return name
    .toLowerCase()
    .replace(/\((tm|r)\)/g, ' ')
    .replace(/\b\d+(st|nd|rd|th) gen\b/g, ' ')
    .replace(/\bcpu\s*@.*$/, ' ')
    .replace(/\b(\d+|eight|six|twelve|sixteen)-core processor\b/g, ' ')
    .replace(/\bwith radeon graphics\b/g, ' ')
    .replace(/\b(amd|intel|processor)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Índices da lista do PortWatch com a placa deste PC. O Windows não diz a memória da placa, então
 * "RTX 3060" junta "RTX 3060 12GB" e "RTX 3060 8GB" quando o nome exato não está na lista.
 */
export function gpuIndexes(list: string[], gpu: string | null): number[] {
  if (!gpu) return []
  const mine = normGpu(gpu)
  if (!mine) return []
  const norm = list.map(normGpu)
  const exact = norm.flatMap((n, i) => (n === mine ? [i] : []))
  if (exact.length) return exact
  return norm.flatMap((n, i) => (n.startsWith(mine + ' ') && /^\d+gb$/.test(n.slice(mine.length + 1)) ? [i] : []))
}

export function cpuIndexes(list: string[], cpu: string | null): number[] {
  if (!cpu) return []
  const mine = normCpu(cpu)
  return mine ? list.flatMap((n, i) => (normCpu(n) === mine ? [i] : [])) : []
}

/** Nome da placa como o PortWatch escreve (para mostrar e para o link); null = não está na lista. */
export function gpuLabel(list: string[], gpu: string | null): string | null {
  const idx = gpuIndexes(list, gpu)
  if (!idx.length) return null
  return idx.length === 1 ? list[idx[0]] : list[idx[0]].replace(/\s+\d+GB$/i, '')
}

/** "github.com/dono/repo", "dono/repo" ou "host/dono/repo", sem diferença de maiúsculas. */
export function repoKey(repo: string): string {
  return repo
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^github\.com\//, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
}

/**
 * Id do build do PortWatch cujo repositório é um dos do provider; null = o PortWatch não acompanha o port.
 * `id` (o `portwatch` do providers.json) vale primeiro: o site esconde o repositório de alguns builds.
 */
export function buildFor(builds: Record<string, CommunityBuild>, repos: string[], id: string | null = null): string | null {
  if (id && Object.hasOwn(builds, id)) return id
  const mine = new Set(repos.map(repoKey))
  return Object.keys(builds).find((id) => builds[id].repo && mine.has(repoKey(builds[id].repo!))) ?? null
}

/**
 * FPS médio de um build num modo de ray tracing, nos testes do Windows com a placa deste PC que chegaram ao
 * jogo. Dentre eles, usa o grupo mais parecido com este PC que tenha SAME_SETUP_MIN testes ou mais, nesta ordem:
 * mesmo processador e mesma memória, mesmo processador, mesma memória; sem nenhum, todos os da placa.
 * A memória é a dos GB redondos (16, 32...), como o PortWatch guarda e como pc.ts lê.
 * Linha do samples: [placa, processador, ram, sistema, degrau, fps, 1% low, flags]; placa/processador são
 * índices das listas da resposta, sistema 1 = Windows, 2 = Linux, 0 = não informado.
 */
export function fpsFor(data: PortwatchData, buildId: string, pc: PcSpecs, mode: 'off' | 'on'): FpsStat | null {
  const rows = data.samples.builds.find((b) => b.id === buildId)?.modes[mode] ?? []
  const gpus = new Set(gpuIndexes(data.samples.gpus, pc.gpu))
  if (!gpus.size) return null
  const cpus = new Set(cpuIndexes(data.samples.cpus, pc.cpu))
  const games = rows.filter((r) => gpus.has(r[0]) && r[3] !== 2 && r[4] >= WORLD && r[5] > 0)
  if (!games.length) return null
  const cpu = (r: number[]): boolean => cpus.has(r[1])
  const ram = (r: number[]): boolean => pc.ram !== null && r[2] === pc.ram
  const groups: { rows: number[][]; sameCpu: boolean; sameRam: boolean }[] = [
    { rows: games.filter((r) => cpu(r) && ram(r)), sameCpu: true, sameRam: true },
    { rows: games.filter(cpu), sameCpu: true, sameRam: false },
    { rows: games.filter(ram), sameCpu: false, sameRam: true }
  ]
  const pick = groups.find((g) => g.rows.length >= SAME_SETUP_MIN) ?? { rows: games, sameCpu: false, sameRam: false }
  const avg = pick.rows.reduce((s, r) => s + r[5], 0) / pick.rows.length
  return {
    avg: Math.round(avg * 10) / 10,
    reports: pick.rows.length,
    sameCpu: pick.sameCpu,
    ram: pick.sameRam ? pc.ram : null
  }
}

/** Tudo o que a tela mostra de um port; null = o PortWatch não acompanha o port. */
export function statsFor(data: PortwatchData, repos: string[], pc: PcSpecs, buildId: string | null = null): Omit<PortwatchStats, 'recommended'> | null {
  const id = buildFor(data.builds, repos, buildId)
  if (!id) return null
  const score = data.builds[id].lab?.score
  return {
    build: id,
    race: typeof score === 'number' && Number.isFinite(score) ? Math.round(score * 10) / 10 : null,
    fps: fpsFor(data, id, pc, 'off'),
    fpsRt: fpsFor(data, id, pc, 'on')
  }
}

/**
 * Port recomendado para este PC, entre os que a tela mostra: o de maior FPS médio com a placa deste PC
 * (e o processador e a memória, quando fpsFor tem testes suficientes com eles; ray tracing desligado, com RECOMMEND_MIN testes ou mais); sem esse dado em nenhum, o mais à frente na
 * corrida. Empate: o primeiro da lista. null = nenhum tem dado.
 */
export function recommend(list: { id: string; stats: Omit<PortwatchStats, 'recommended'> | null }[]): string | null {
  return recommendByFps(list) ?? bestBy(list, (s) => s.race)
}

/** Só pelo FPS com a placa deste PC (RECOMMEND_MIN testes ou mais); null = nenhum port tem. */
export function recommendByFps(list: { id: string; stats: Omit<PortwatchStats, 'recommended'> | null }[]): string | null {
  return bestBy(list, (s) => (s.fps && s.fps.reports >= RECOMMEND_MIN ? s.fps.avg : null))
}

/** O de maior valor; empate: o primeiro da lista. null = nenhum tem valor. */
export function bestBy<T>(list: { id: string; stats: T | null }[], score: (s: T) => number | null): string | null {
  let id: string | null = null
  let top = -Infinity
  for (const p of list) {
    const v = p.stats ? score(p.stats) : null
    if (v !== null && v > top) {
      top = v
      id = p.id
    }
  }
  return id
}

/** Página do estimador do PortWatch já com as peças deste PC. */
export function fpsPageUrl(data: PortwatchData | null, pc: PcSpecs): string {
  const q = new URLSearchParams()
  const gpu = data ? gpuLabel(data.samples.gpus, pc.gpu) : null
  if (gpu) q.set('gpu', gpu)
  const cpu = data ? data.samples.cpus[cpuIndexes(data.samples.cpus, pc.cpu)[0]] : undefined
  if (cpu) q.set('cpu', cpu)
  if (pc.ram) q.set('ram', String(pc.ram))
  q.set('os', 'Windows')
  q.set('rt', 'off')
  return `${PORTWATCH}/fps/#${q.toString()}`
}

function isData(c: unknown, s: unknown): boolean {
  const cb = (c as { builds?: unknown })?.builds
  const sb = s as PortwatchData['samples']
  return (
    typeof cb === 'object' && cb !== null &&
    Array.isArray(sb?.gpus) && Array.isArray(sb?.cpus) && Array.isArray(sb?.builds)
  )
}

/** Baixa os dois JSON (poucas centenas de KB). Erro = sem dados agora; a tela simplesmente não mostra. */
export async function fetchPortwatch(base = PORTWATCH, timeoutMs = 15000): Promise<PortwatchData> {
  const get = async (path: string): Promise<unknown> => {
    const res = await fetch(`${base}/${path}`, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error(`PortWatch ${path}: HTTP ${res.status}`)
    return res.json()
  }
  const [community, samples] = await Promise.all([get('data/community.json'), get('api/lab/samples')])
  if (!isData(community, samples)) throw new Error('PortWatch: unexpected data')
  return { builds: (community as { builds: Record<string, CommunityBuild> }).builds, samples: samples as PortwatchData['samples'] }
}
