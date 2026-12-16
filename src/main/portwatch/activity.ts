/**
 * actiVIty (activity.wtf): reserva do PortWatch para os ports que ele não acompanha (o Clancy, por exemplo).
 * Dá a posição e a nota do port no site e estima o FPS com as peças deste PC, no Series X e no Series S,
 * para recomendar em qual dos dois jogar.
 *
 * Fontes, as mesmas que o site usa (rotas sem chave):
 *  - api/overview: os builds, com nota, posição, situação, repositório e o FPS do teste justo.
 *  - api/estimator: o modelo do estimador ("Will it run on my PC?"): placas, processadores, o FPS base de
 *    cada build na placa de referência (RTX 5050 Laptop, Series S, ray tracing no mínimo) e testes medidos.
 *
 * A conta segue a fórmula que o site documenta (docs/tracking/estimator.md do activityweb): FPS base vezes
 * placa, placa de entrada, processador, memória, memória de vídeo, marca, perfil de console e ray tracing,
 * limitado a 1..60. Build sem FPS base no modelo usa o FPS do teste justo do próprio build.
 * Funções puras daqui são testadas no Vitest; fetchActivity() é quem vai à rede.
 */
import type { ActivityEstimate, ActivityStats, ConsoleProfile } from '../../shared/ipc'
import { normGpu, repoKey, type PcSpecs } from './portwatch'

export const ACTIVITY = 'https://activity.wtf'

/** O FPS a partir do qual o Series X vale a pena (o `targetFps` do método do site). */
export const TARGET_FPS = 30

export interface ActivityGpu {
  id: string
  name: string
  vendor: string
  /** relativo à RTX 5060 Ti = 1 */
  perf: number
  defaultVram: number
}

export interface ActivityCpu {
  id: string
  name: string
  perf: number
}

export interface Baseline {
  /** FPS na placa de referência, Series S, ray tracing no mínimo */
  avg: number
  gpuPerf: number
  cpuPerf: number
  gpuW: number
  vramNeed: number
  ramNeed: number
  amdPenalty: number
  nvPenalty: number
}

export interface ActivityModel {
  gpus: ActivityGpu[]
  cpus: ActivityCpu[]
  buildBaselines: Record<string, Baseline>
  consoleProfile: { seriesXOverS: number; smallVramGb: number; seriesXOverSSmallVram: number }
  /** build → perfil → id da placa → FPS de um teste justo */
  measuredFairFps: Record<string, Partial<Record<ConsoleProfile, Record<string, number>>>>
}

export interface ActivityBuild {
  id: string
  name: string
  rank: number | null
  score: number | null
  status: string | null
  verified: boolean
  /** "nvidia", "amd" */
  vendors: string[]
  repos: string[]
  /** o teste justo que a nota usa */
  bench: { gpu: string | null; fps: number } | null
}

export interface ActivityData {
  builds: ActivityBuild[]
  model: ActivityModel
}

/** A placa da referência do estimador (RTX 5050 Laptop). */
const REF_GPU_PERF = 0.5
/** Placa de notebook fora da lista: a de mesa com este fator (a RTX 5050 Laptop rende 0,5/0,62 da de mesa). */
const LAPTOP_FACTOR = 0.8

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

// ---------- peças deste PC ----------

/**
 * A placa deste PC na lista do estimador. "NVIDIA GeForce RTX 4070 SUPER" acha "NVIDIA RTX 4070 Super";
 * a Ti Super acha a "4070 Ti" (a lista só tem essa). Notebook fora da lista: a de mesa, aproximada.
 */
export function matchGpu(list: ActivityGpu[], name: string | null): { gpu: ActivityGpu; approx: boolean } | null {
  if (!name) return null
  const mine = normGpu(name).replace(/\s+gpu$/, '')
  if (!mine) return null
  const norm = list.map((g) => normGpu(g.name))
  const find = (n: string): ActivityGpu | null => {
    const i = norm.indexOf(n)
    return i >= 0 ? list[i] : null
  }
  const exact = find(mine) ?? find(mine.replace(/\s+super$/, ''))
  if (exact) return { gpu: exact, approx: false }
  if (/\blaptop\b/.test(mine)) {
    const desk = find(mine.replace(/\s*\blaptop\b\s*/, ' ').trim()) ?? find(mine.replace(/\s*\blaptop\b\s*/, ' ').trim().replace(/\s+super$/, ''))
    if (desk) return { gpu: { ...desk, perf: desk.perf * LAPTOP_FACTOR }, approx: true }
  }
  return null
}

/** Modelos de um nome de processador: "AMD Ryzen 5 7500F / 7600X" → 7500f, 7600x; "Core i7-13700K" → 13700k. */
function cpuModels(name: string): string[] {
  return [...name.toLowerCase().matchAll(/(?:^|[\s/-])(\d{3,5}[a-z]{0,3}\d?[a-z]{0,2})(?=$|[\s/,])/g)].map((m) => m[1])
}

/** O processador deste PC na lista do estimador; o "F" (sem vídeo integrado) não muda o desempenho. */
export function matchCpu(list: ActivityCpu[], name: string | null): ActivityCpu | null {
  if (!name) return null
  const intel = /intel/i.test(name)
  const mine = cpuModels(name.replace(/\((tm|r)\)/gi, ' '))
  if (!mine.length) return null
  const same = list.filter((c) => /intel/i.test(c.name) === intel)
  for (const loose of [false, true]) {
    const key = (m: string): string => (loose ? m.replace(/f$/, '') : m)
    const wanted = new Set(mine.map(key))
    const hit = same.find((c) => cpuModels(c.name).some((m) => wanted.has(key(m))))
    if (hit) return hit
  }
  return null
}

// ---------- estimativa ----------

/** Placa de entrada perde quadros a mais; relativo à placa de referência, que também é de entrada. */
const entry = (perf: number): number => (perf < 0.66 ? Math.max(0.54, Math.pow(perf / 0.66, 0.78)) : 1)

export interface Hardware {
  gpu: ActivityGpu
  /** null = fora da lista: conta como neutro */
  cpu: ActivityCpu | null
  ram: number | null
  vram: number
}

/** FPS médio estimado (1..60) de um build com estas peças. */
export function estimateFps(model: ActivityModel, base: Baseline, hw: Hardware, profile: ConsoleProfile, rt: boolean): number {
  const gpuF = Math.pow(hw.gpu.perf / base.gpuPerf, base.gpuW) * (entry(hw.gpu.perf) / entry(base.gpuPerf))
  const p = hw.cpu?.perf
  const cpuF = p === undefined ? 1 : p < 0.85 ? Math.max(0.56, Math.pow(p / 0.85, 0.72)) : Math.min(1.08, Math.pow(p / base.cpuPerf, 0.22))
  const ram = hw.ram
  const ramF = ram === null ? 1 : ram <= 8 ? 0.58 : ram < 16 ? 0.75 : ram < base.ramNeed ? Math.max(0.84, 1 - (base.ramNeed - ram) * 0.01) : 1
  const short = Math.max(0, base.vramNeed - hw.vram)
  const vramF = short > 0 ? Math.max(0.52, 1 - short * 0.052) : 1
  const vendorF = hw.gpu.vendor === 'amd' ? base.amdPenalty : base.nvPenalty
  const cp = model.consoleProfile
  const consoleF = profile === 'series-s' ? 1 : hw.vram < cp.smallVramGb ? cp.seriesXOverSSmallVram : cp.seriesXOverS
  const rtF = rt ? (hw.gpu.vendor === 'amd' ? 0.66 : 0.74) : 1
  const avg = base.avg * gpuF * cpuF * ramF * vramF * vendorF * consoleF * rtF
  return Math.min(60, Math.max(1, avg))
}

/**
 * O FPS base de um build: o do modelo; sem ele, o do teste justo do próprio build, trazido para a placa de
 * referência pela mesma curva (o teste justo é o mesmo que os do modelo: Series S, ray tracing no mínimo).
 */
export function baselineFor(data: ActivityData, b: ActivityBuild): Baseline | null {
  const m = data.model.buildBaselines[b.id]
  if (m) return m
  if (!b.bench) return null
  const name = b.bench.gpu?.replace(/\s+\d+\s*GB$/i, '') ?? null
  const gpu = name ? matchGpu(data.model.gpus, name) : null
  if (!gpu) return null
  const toRef = Math.pow(gpu.gpu.perf / REF_GPU_PERF, 0.42) * (entry(gpu.gpu.perf) / entry(REF_GPU_PERF))
  return {
    avg: b.bench.fps / toRef,
    gpuPerf: REF_GPU_PERF,
    cpuPerf: 0.96,
    gpuW: 0.42,
    vramNeed: 7.5,
    ramNeed: 16,
    // a marca que o build não suporta já fica de fora antes
    amdPenalty: 1,
    nvPenalty: 1
  }
}

const round = (v: number): number => Math.round(v * 10) / 10

/**
 * O que o actiVIty diz de um port para este PC: Series X quando a estimativa passa de TARGET_FPS, senão o
 * Series S. Um teste de verdade com esta placa e este perfil vale no lugar da estimativa.
 */
export function estimateFor(data: ActivityData, b: ActivityBuild, pc: PcSpecs): { estimate: ActivityEstimate | null; missing: ActivityStats['missing'] } {
  const g = matchGpu(data.model.gpus, pc.gpu)
  if (!g) return { estimate: null, missing: 'gpu' }
  if (b.vendors.length && !b.vendors.includes(g.gpu.vendor)) return { estimate: null, missing: 'vendor' }
  const base = baselineFor(data, b)
  if (!base) return { estimate: null, missing: 'data' }
  const cpu = matchCpu(data.model.cpus, pc.cpu)
  const hw: Hardware = { gpu: g.gpu, cpu, ram: pc.ram, vram: g.gpu.defaultVram }
  const at = (profile: ConsoleProfile): { fps: number; measured: boolean } => {
    const measured = g.approx ? undefined : data.model.measuredFairFps[b.id]?.[profile]?.[g.gpu.id]
    return typeof measured === 'number' ? { fps: measured, measured: true } : { fps: estimateFps(data.model, base, hw, profile, false), measured: false }
  }
  const x = at('series-x')
  const s = at('series-s')
  const profile: ConsoleProfile = x.fps >= TARGET_FPS ? 'series-x' : 'series-s'
  const pick = profile === 'series-x' ? x : s
  const other = profile === 'series-x' ? s : x
  return {
    missing: null,
    estimate: {
      gpu: g.gpu.name.replace(/^(NVIDIA|AMD|Intel)\s+/i, ''),
      profile,
      fps: round(pick.fps),
      low: round(pick.fps * 0.75),
      high: round(pick.fps * 1.25),
      measured: pick.measured,
      other: { profile: profile === 'series-x' ? 'series-s' : 'series-x', fps: round(other.fps) },
      fpsRt: round(estimateFps(data.model, base, hw, profile, true)),
      heavy: s.fps < TARGET_FPS,
      approx: g.approx || cpu === null
    }
  }
}

/**
 * FPS para comparar ports entre si: todos no Series S, porque o perfil que cada um recomenda varia
 * (um port no Series X a 32 FPS roda mais que outro no Series S a 38).
 */
export function comparableFps(e: ActivityEstimate): number {
  return e.profile === 'series-s' ? e.fps : e.other.fps
}

/**
 * O build do actiVIty cujo repositório é um dos do provider; null = o site não tem o port.
 * `id` (o `activity` do providers.json) vale primeiro: o site pode guardar um endereço antigo do repositório.
 */
export function activityBuildFor(builds: ActivityBuild[], repos: string[], id: string | null = null): ActivityBuild | null {
  const byId = id ? builds.find((b) => b.id === id) : undefined
  if (byId) return byId
  const mine = new Set(repos.map(repoKey))
  return builds.find((b) => b.repos.some((r) => mine.has(repoKey(r)))) ?? null
}

/** Tudo o que a tela mostra de um port; null = o actiVIty não tem o port. */
export function activityFor(data: ActivityData, repos: string[], pc: PcSpecs, buildId: string | null = null): Omit<ActivityStats, 'recommended'> | null {
  const b = activityBuildFor(data.builds, repos, buildId)
  if (!b) return null
  return {
    build: b.id,
    name: b.name,
    url: `${ACTIVITY}/builds/${encodeURIComponent(b.id)}`,
    rank: b.rank,
    score: b.score,
    status: b.status,
    verified: b.verified,
    ...estimateFor(data, b, pc)
  }
}

// ---------- rede ----------

/** api/overview → builds; o que não tem a forma esperada fica de fora. */
export function parseOverview(json: unknown): ActivityBuild[] {
  const list = (json as { builds?: unknown })?.builds
  if (!Array.isArray(list)) throw new Error('actiVIty: unexpected overview')
  return list.flatMap((o: Record<string, unknown>): ActivityBuild[] => {
    const id = str(o?.id)
    if (!id) return []
    const repo = (o.repo ?? null) as { webUrl?: unknown; key?: unknown } | null
    const repos = [str(o.repoUrl), str(repo?.webUrl), str(repo?.key)].filter((r): r is string => r !== null)
    const score = (o.score ?? null) as { value?: unknown } | null
    const bench = (o.benchmark ?? null) as { gpu?: unknown; avgFps?: unknown } | null
    const fps = num(bench?.avgFps)
    return [
      {
        id,
        name: str(o.name) ?? id,
        rank: num(o.rank),
        score: num(score?.value),
        status: str(o.status),
        verified: o.verified === true,
        vendors: Array.isArray(o.vendors) ? o.vendors.filter((v): v is string => typeof v === 'string').map((v) => v.toLowerCase()) : [],
        repos,
        bench: fps !== null && fps > 0 ? { gpu: str(bench?.gpu), fps } : null
      }
    ]
  })
}

/** api/estimator → o modelo; sem placas ou sem perfil de console não dá para estimar. */
export function parseModel(json: unknown): ActivityModel {
  const m = json as Partial<ActivityModel> | null
  const cp = m?.consoleProfile
  if (!Array.isArray(m?.gpus) || !Array.isArray(m?.cpus) || typeof m?.buildBaselines !== 'object' || !cp || num(cp.seriesXOverS) === null)
    throw new Error('actiVIty: unexpected estimator')
  return {
    gpus: m.gpus.filter((g) => str(g?.id) && str(g?.name) && num(g?.perf) && num(g?.defaultVram)),
    cpus: m.cpus.filter((c) => str(c?.id) && str(c?.name) && num(c?.perf)),
    buildBaselines: m.buildBaselines ?? {},
    consoleProfile: {
      seriesXOverS: cp.seriesXOverS,
      smallVramGb: num(cp.smallVramGb) ?? 10,
      seriesXOverSSmallVram: num(cp.seriesXOverSSmallVram) ?? cp.seriesXOverS
    },
    measuredFairFps: (m.measuredFairFps as ActivityModel['measuredFairFps']) ?? {}
  }
}

/** Baixa os dois JSON (umas dezenas de KB). Erro = sem dados agora; a tela simplesmente não mostra. */
export async function fetchActivity(base = ACTIVITY, timeoutMs = 15000): Promise<ActivityData> {
  const get = async (path: string): Promise<unknown> => {
    const res = await fetch(`${base}/${path}`, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error(`actiVIty ${path}: HTTP ${res.status}`)
    // rota desconhecida volta a página do site com 200
    if (!/json/i.test(res.headers.get('content-type') ?? '')) throw new Error(`actiVIty ${path}: not JSON`)
    return res.json()
  }
  const [overview, estimator] = await Promise.all([get('api/overview'), get('api/estimator')])
  return { builds: parseOverview(overview), model: parseModel(estimator) }
}
