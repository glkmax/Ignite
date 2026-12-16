import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  activityBuildFor,
  activityFor,
  baselineFor,
  comparableFps,
  estimateFps,
  fetchActivity,
  matchCpu,
  matchGpu,
  parseModel,
  parseOverview,
  type ActivityData,
  type ActivityModel,
  type Baseline
} from './activity'
import { bestBy } from './portwatch'

// recorte do formato real: api/estimator e api/overview do activity.wtf
const model: ActivityModel = parseModel({
  gpus: [
    { id: 'rtx3060', name: 'NVIDIA RTX 3060', vendor: 'nvidia', perf: 0.56, defaultVram: 12 },
    { id: 'rtx4060', name: 'NVIDIA RTX 4060', vendor: 'nvidia', perf: 0.66, defaultVram: 8 },
    { id: 'rtx4070s', name: 'NVIDIA RTX 4070 Super', vendor: 'nvidia', perf: 1.2, defaultVram: 12 },
    { id: 'rtx4070tis', name: 'NVIDIA RTX 4070 Ti', vendor: 'nvidia', perf: 1.4, defaultVram: 16 },
    { id: 'rtx5050m', name: 'NVIDIA RTX 5050 Laptop', vendor: 'nvidia', perf: 0.5, defaultVram: 8 },
    { id: 'rtx5070', name: 'NVIDIA RTX 5070', vendor: 'nvidia', perf: 1.24, defaultVram: 12 },
    { id: 'rtx5090', name: 'NVIDIA RTX 5090', vendor: 'nvidia', perf: 2.75, defaultVram: 32 },
    { id: 'rx7800xt', name: 'AMD RX 7800 XT', vendor: 'amd', perf: 1.08, defaultVram: 16 }
  ],
  cpus: [
    { id: '5600x', name: 'AMD Ryzen 5 5600 / 5600X', group: 'AMD Ryzen', perf: 0.78 },
    { id: '5800x3d', name: 'AMD Ryzen 7 5800X3D', group: 'AMD Ryzen', perf: 0.95 },
    { id: '7600x', name: 'AMD Ryzen 5 7500F / 7600X', group: 'AMD Ryzen', perf: 0.96 },
    { id: '12400f', name: 'Intel Core i5-12400F', group: 'Intel', perf: 0.76 },
    { id: '13700k', name: 'Intel Core i7-13700K', group: 'Intel', perf: 0.96 },
    { id: '13700kf', name: 'Intel Core i7-13700KF', group: 'Intel', perf: 0.96 }
  ],
  buildBaselines: {
    vodka: { avg: 22.7, low: 17, peak: 36, gpuPerf: 0.5, cpuPerf: 0.96, cpuW: 0.58, gpuW: 0.42, vramNeed: 6.9, ramNeed: 16, amdPenalty: 0.92, nvPenalty: 1, baseStab: 72, basis: 'ours' }
  },
  consoleProfile: { baseline: 'series-s', seriesXOverS: 0.78, smallVramGb: 10, seriesXOverSSmallVram: 0.29 },
  measuredFairFps: { vodka: { 'series-s': { rtx5090: 55 } } }
})

const overview = {
  builds: [
    {
      id: 'clancy-larp',
      name: 'clancy-larp',
      rank: 1,
      score: { value: 79, confidence: 'medium' },
      status: 'Playable',
      verified: true,
      vendors: ['nvidia', 'amd'],
      repoUrl: 'https://github.com/ka1qux/clancy-larp',
      repo: { key: 'github.com/ka1qux/clancy-larp', webUrl: 'https://github.com/ka1qux/clancy-larp' },
      benchmark: { gpu: 'NVIDIA RTX 5050 Laptop 8 GB', avgFps: 20.9, referenceRig: true }
    },
    {
      id: 'vodka',
      name: 'vodka',
      rank: 3,
      score: { value: 79 },
      status: 'Playable',
      verified: true,
      vendors: ['nvidia', 'amd'],
      repoUrl: 'https://github.com/skuza-oss/vodka',
      benchmark: { gpu: 'NVIDIA RTX 5050 Laptop 8 GB', avgFps: 24.3, referenceRig: true }
    },
    // só NVIDIA, teste justo numa RTX 5090
    { id: 'so-nvidia', name: 'Só NVIDIA', rank: 9, score: { value: 60 }, status: 'In-Game', verified: false, vendors: ['nvidia'], repoUrl: 'https://git.exemplo.com/dono/so-nvidia', benchmark: { gpu: 'NVIDIA RTX 5090 32 GB', avgFps: 50 } },
    { id: 'sem-teste', name: 'Sem teste', rank: null, score: null, status: 'Boots', verified: false, vendors: [], repoUrl: 'https://github.com/dono/sem-teste', benchmark: null },
    { name: 'sem id' }
  ]
}
const data: ActivityData = { builds: parseOverview(overview), model }

const rtx5070 = { gpu: 'NVIDIA GeForce RTX 5070', cpu: 'AMD Ryzen 7 5800X3D 8-Core Processor', ram: 32 }
const laptop = { gpu: 'NVIDIA GeForce RTX 5050 Laptop GPU', cpu: 'AMD Ryzen 5 7600X 6-Core Processor', ram: 32 }

describe('peças do Windows → lista do actiVIty', () => {
  it('placas', () => {
    expect(matchGpu(model.gpus, 'NVIDIA GeForce RTX 5070')).toEqual({ gpu: model.gpus[5], approx: false })
    expect(matchGpu(model.gpus, 'NVIDIA GeForce RTX 4070 SUPER')?.gpu.id).toBe('rtx4070s')
    // a lista só tem a "4070 Ti" (a de 16 GB)
    expect(matchGpu(model.gpus, 'NVIDIA GeForce RTX 4070 Ti SUPER')?.gpu.id).toBe('rtx4070tis')
    expect(matchGpu(model.gpus, 'NVIDIA GeForce RTX 5050 Laptop GPU')).toEqual({ gpu: model.gpus[4], approx: false })
    expect(matchGpu(model.gpus, 'AMD Radeon RX 7800 XT')?.gpu.id).toBe('rx7800xt')
    expect(matchGpu(model.gpus, 'NVIDIA GeForce GTX 1060 6GB')).toBeNull()
    expect(matchGpu(model.gpus, null)).toBeNull()
  })

  it('placa de notebook fora da lista: a de mesa, aproximada', () => {
    const m = matchGpu(model.gpus, 'NVIDIA GeForce RTX 4060 Laptop GPU')
    expect(m?.gpu.id).toBe('rtx4060')
    expect(m?.gpu.perf).toBeCloseTo(0.66 * 0.8)
    expect(m?.approx).toBe(true)
  })

  it('processadores', () => {
    expect(matchCpu(model.cpus, 'AMD Ryzen 7 5800X3D 8-Core Processor')?.id).toBe('5800x3d')
    expect(matchCpu(model.cpus, 'AMD Ryzen 5 5600 6-Core Processor')?.id).toBe('5600x')
    expect(matchCpu(model.cpus, 'AMD Ryzen 5 7500F 6-Core Processor')?.id).toBe('7600x')
    expect(matchCpu(model.cpus, '13th Gen Intel(R) Core(TM) i7-13700K')?.id).toBe('13700k')
    expect(matchCpu(model.cpus, '13th Gen Intel(R) Core(TM) i7-13700KF')?.id).toBe('13700kf')
    // sem o F: o mesmo desempenho
    expect(matchCpu(model.cpus, 'Intel(R) Core(TM) i5-12400')?.id).toBe('12400f')
    // notebook (H) não está na lista
    expect(matchCpu(model.cpus, '13th Gen Intel(R) Core(TM) i7-13700H')).toBeNull()
    expect(matchCpu(model.cpus, null)).toBeNull()
  })
})

describe('estimativa', () => {
  const base = model.buildBaselines.vodka as Baseline
  const ref = { gpu: model.gpus[4], cpu: model.cpus[2], ram: 32, vram: 8 }

  it('na placa de referência, Series S: o FPS base', () => {
    expect(estimateFps(model, base, ref, 'series-s', false)).toBeCloseTo(22.7)
  })

  it('Series X com menos de 10 GB de vídeo cai para 29%; ray tracing tira 26% na NVIDIA', () => {
    expect(estimateFps(model, base, ref, 'series-x', false)).toBeCloseTo(22.7 * 0.29)
    expect(estimateFps(model, base, ref, 'series-s', true)).toBeCloseTo(22.7 * 0.74)
  })

  it('placa mais forte rende mais, limitado a 60', () => {
    const fast = estimateFps(model, base, { ...ref, gpu: model.gpus[5], vram: 12 }, 'series-s', false)
    expect(fast).toBeGreaterThan(30)
    expect(fast).toBeCloseTo(22.7 * Math.pow(1.24 / 0.5, 0.42) / Math.pow(0.5 / 0.66, 0.78), 5)
    expect(estimateFps(model, { ...base, avg: 200 }, ref, 'series-s', false)).toBe(60)
  })

  it('pouca memória e processador fraco pesam; processador desconhecido é neutro', () => {
    expect(estimateFps(model, base, { ...ref, ram: 8 }, 'series-s', false)).toBeCloseTo(22.7 * 0.58)
    expect(estimateFps(model, base, { ...ref, cpu: model.cpus[3] }, 'series-s', false)).toBeLessThan(22.7)
    expect(estimateFps(model, base, { ...ref, cpu: null }, 'series-s', false)).toBeCloseTo(22.7)
  })

  it('build fora do modelo: o teste justo do próprio build, trazido para a placa de referência', () => {
    const clancy = data.builds.find((b) => b.id === 'clancy-larp')!
    expect(baselineFor(data, clancy)?.avg).toBeCloseTo(20.9)
    // 50 FPS na RTX 5090 = bem menos na RTX 5050 Laptop
    const nv = data.builds.find((b) => b.id === 'so-nvidia')!
    const b = baselineFor(data, nv)!
    expect(b.avg).toBeCloseTo((50 * Math.pow(0.5 / 0.66, 0.78)) / Math.pow(2.75 / 0.5, 0.42))
    expect(baselineFor(data, data.builds.find((x) => x.id === 'sem-teste')!)).toBeNull()
    // com FPS base no modelo, ele vale
    expect(baselineFor(data, data.builds.find((x) => x.id === 'vodka')!)?.avg).toBe(22.7)
  })
})

describe('o port para este PC', () => {
  it('acha o build pelo repositório', () => {
    expect(activityBuildFor(data.builds, ['ka1qux/clancy-larp'])?.id).toBe('clancy-larp')
    expect(activityBuildFor(data.builds, ['https://github.com/skuza-oss/vodka', 'https://git.gtahub.st/skuza/vodka'])?.id).toBe('vodka')
    expect(activityBuildFor(data.builds, ['https://git.exemplo.com/dono/so-nvidia.git'])?.id).toBe('so-nvidia')
    expect(activityBuildFor(data.builds, ['teste/nao-existe'])).toBeNull()
    expect(activityFor(data, ['teste/nao-existe'], rtx5070)).toBeNull()
  })

  it('o id do providers.json vale quando o site guarda outro endereço do repositório', () => {
    // o build aponta para github.com/ka1qux/clancy-larp; o port mudou de servidor
    expect(activityBuildFor(data.builds, ['git.outro.st/ka1qux/clancy-larp'])).toBeNull()
    expect(activityBuildFor(data.builds, ['git.outro.st/ka1qux/clancy-larp'], 'clancy-larp')?.id).toBe('clancy-larp')
    expect(activityFor(data, ['git.outro.st/ka1qux/clancy-larp'], rtx5070, 'clancy-larp')?.build).toBe('clancy-larp')
    // id que o site não tem: volta ao repositório
    expect(activityBuildFor(data.builds, ['ka1qux/clancy-larp'], 'sumiu')?.id).toBe('clancy-larp')
  })

  it('Clancy numa RTX 5070: Series S, porque o Series X fica abaixo de 30 FPS', () => {
    const a = activityFor(data, ['ka1qux/clancy-larp'], rtx5070)!
    expect(a).toMatchObject({ build: 'clancy-larp', url: 'https://activity.wtf/builds/clancy-larp', rank: 1, score: 79, status: 'Playable', verified: true, missing: null })
    const e = a.estimate!
    expect(e).toMatchObject({ gpu: 'RTX 5070', profile: 'series-s', measured: false, heavy: false, approx: false })
    expect(e.fps).toBeGreaterThanOrEqual(30)
    expect(e.other.profile).toBe('series-x')
    expect(e.other.fps).toBeLessThan(30)
    expect(e.low).toBeCloseTo(e.fps * 0.75, 0)
    expect(e.fpsRt).toBeLessThan(e.fps)
  })

  it('placa forte: Series X; um teste medido vale no lugar da estimativa', () => {
    const big = { gpu: 'NVIDIA GeForce RTX 5090', cpu: 'AMD Ryzen 7 5800X3D', ram: 64 }
    const e = activityFor(data, ['skuza-oss/vodka'], big)!.estimate!
    expect(e.profile).toBe('series-x')
    expect(e.fps).toBeGreaterThanOrEqual(30)
    expect(e.other).toEqual({ profile: 'series-s', fps: 55 })
  })

  it('placa de entrada: Series S, e avisa que nem ele chega a 30 FPS', () => {
    const e = activityFor(data, ['ka1qux/clancy-larp'], laptop)!.estimate!
    expect(e).toMatchObject({ profile: 'series-s', fps: 20.9, heavy: true, measured: false })
  })

  it('sem estimativa: placa fora da lista, marca sem suporte, port sem teste', () => {
    expect(activityFor(data, ['ka1qux/clancy-larp'], { ...rtx5070, gpu: 'NVIDIA GeForce GTX 1060 6GB' })).toMatchObject({ estimate: null, missing: 'gpu' })
    expect(activityFor(data, ['https://git.exemplo.com/dono/so-nvidia'], { ...rtx5070, gpu: 'AMD Radeon RX 7800 XT' })).toMatchObject({ estimate: null, missing: 'vendor' })
    expect(activityFor(data, ['dono/sem-teste'], rtx5070)).toMatchObject({ estimate: null, missing: 'data', rank: null, score: null })
  })

  it('processador fora da lista: estimativa aproximada', () => {
    expect(activityFor(data, ['ka1qux/clancy-larp'], { ...rtx5070, cpu: '13th Gen Intel(R) Core(TM) i7-13700H' })?.estimate?.approx).toBe(true)
  })

  it('o recomendado entre os ports: o de maior FPS estimado, todos no Series S', () => {
    const list = ['ka1qux/clancy-larp', 'skuza-oss/vodka', 'teste/nao-existe'].map((r, i) => ({ id: `p${i}`, stats: activityFor(data, [r], rtx5070) }))
    const [clancy, vodka] = list.map((p) => p.stats?.estimate)
    // o VODKA recomenda Series X (menos FPS que o Clancy no Series S), mas no Series S rende mais
    expect(clancy?.profile).toBe('series-s')
    expect(vodka?.profile).toBe('series-x')
    expect(vodka!.fps).toBeLessThan(clancy!.fps)
    expect(bestBy(list, (a) => (a.estimate ? comparableFps(a.estimate) : null))).toBe('p1')
  })
})

describe('respostas do site', () => {
  it('o overview vira builds; sem id fica de fora', () => {
    expect(data.builds.map((b) => b.id)).toEqual(['clancy-larp', 'vodka', 'so-nvidia', 'sem-teste'])
    expect(data.builds[0]).toMatchObject({ rank: 1, score: 79, vendors: ['nvidia', 'amd'], bench: { gpu: 'NVIDIA RTX 5050 Laptop 8 GB', fps: 20.9 } })
    expect(data.builds[0].repos).toContain('github.com/ka1qux/clancy-larp')
    expect(data.builds[3].bench).toBeNull()
  })

  it('formato inesperado: erro', () => {
    expect(() => parseOverview({})).toThrow()
    expect(() => parseModel({ gpus: [] })).toThrow()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('rota desconhecida volta a página do site com 200: erro, não dados', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }))
    await expect(fetchActivity('https://exemplo.test')).rejects.toThrow(/not JSON/)
  })

  it('baixa os dois JSON', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url)
      const body = url.endsWith('api/overview') ? overview : { ...model, consoleProfile: model.consoleProfile }
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    const got = await fetchActivity('https://exemplo.test')
    expect(asked.sort()).toEqual(['https://exemplo.test/api/estimator', 'https://exemplo.test/api/overview'])
    expect(got.builds).toHaveLength(4)
    expect(got.model.gpus).toHaveLength(8)
  })
})
