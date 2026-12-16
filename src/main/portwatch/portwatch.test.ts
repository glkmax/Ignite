import { describe, expect, it } from 'vitest'
import { buildFor, cpuIndexes, fpsFor, fpsPageUrl, gpuIndexes, gpuLabel, normCpu, normGpu, recommend, statsFor, type PortwatchData } from './portwatch'
import { pickGpuName, ramGb } from './pc'

// recorte do formato real: data/community.json (builds) e api/lab/samples
const GPUS = ['RTX 5070', 'RX 7800 XT', 'RTX 3060 12GB', 'RTX 3060 8GB', 'RTX 4060 Laptop', 'Radeon 8060S', 'Arc B580']
const CPUS = ['Ryzen 7 5800X3D', 'Core i7-13700K', 'Ryzen 5 5600']
const row = (gpu: number, cpu: number, fps: number, reached = 5, os = 1, ram = 32): number[] => [gpu, cpu, ram, os, reached, fps, fps * 0.6, 0]
const data: PortwatchData = {
  builds: {
    cnf: { name: 'LarpCity', repo: 'git.larpcity.xyz/larpcity/larp', lab: { score: 90.7 } },
    minixs: { name: 'MiniXS', repo: 'Androtim/MiniXS', lab: { score: 89.5 } },
    vodka: { name: 'vodka', repo: 'skuza-oss/vodka', lab: { score: 86.5 } },
    other: { name: 'Other', repo: null, lab: null }
  },
  samples: {
    gpus: GPUS,
    cpus: CPUS,
    builds: [
      // LarpCity: 4 testes com a RTX 5070, 3 deles com o 5800X3D; um que não chegou ao jogo e um no Linux não contam
      { id: 'cnf', modes: { off: [row(0, 0, 30), row(0, 0, 32), row(0, 0, 34), row(0, 1, 50), row(0, 0, 99, 3), row(0, 0, 99, 5, 2), row(1, 2, 20)], on: [row(0, 2, 25)] } },
      // MiniXS: 2 testes com a RTX 5070, outros processadores
      { id: 'minixs', modes: { off: [row(0, 1, 40), row(0, 2, 44)], on: [] } },
      { id: 'vodka', modes: { off: [row(1, 0, 27)], on: [] } },
      // memória: 3 testes com 16 GB (um deles com o 5800X3D), 2 com 32 GB e o 5800X3D
      {
        id: 'ram',
        modes: { off: [row(0, 0, 20, 5, 1, 16), row(0, 1, 22, 5, 1, 16), row(0, 2, 24, 5, 1, 16), row(0, 0, 40), row(0, 0, 44)], on: [] }
      }
    ]
  }
}
const pc = { gpu: 'NVIDIA GeForce RTX 5070', cpu: 'AMD Ryzen 7 5800X3D 8-Core Processor', ram: 32 }

describe('nomes do Windows → nomes do PortWatch', () => {
  it('placas', () => {
    expect(normGpu('NVIDIA GeForce RTX 5070')).toBe('rtx 5070')
    expect(normGpu('AMD Radeon RX 7800 XT')).toBe('rx 7800 xt')
    expect(normGpu('NVIDIA GeForce RTX 4060 Laptop GPU')).toBe('rtx 4060 laptop')
    expect(normGpu('AMD Radeon(TM) 8060S Graphics')).toBe('radeon 8060s')
    expect(normGpu('Intel(R) Arc(TM) B580 Graphics')).toBe('arc b580')
    expect(gpuIndexes(GPUS, 'NVIDIA GeForce RTX 4060 Laptop GPU')).toEqual([4])
    // sem a memória no nome: as duas variantes
    expect(gpuIndexes(GPUS, 'NVIDIA GeForce RTX 3060')).toEqual([2, 3])
    expect(gpuLabel(GPUS, 'NVIDIA GeForce RTX 3060')).toBe('RTX 3060')
    // "RTX 3060" não pega a "RTX 3060 Ti", nem uma placa que não está na lista
    expect(gpuIndexes(['RTX 3060 Ti'], 'NVIDIA GeForce RTX 3060')).toEqual([])
    expect(gpuIndexes(GPUS, 'Microsoft Basic Display Adapter')).toEqual([])
    expect(gpuIndexes(GPUS, null)).toEqual([])
  })
  it('processadores', () => {
    expect(normCpu('AMD Ryzen 7 5800X3D 8-Core Processor')).toBe('ryzen 7 5800x3d')
    expect(normCpu('13th Gen Intel(R) Core(TM) i7-13700K')).toBe('core i7-13700k')
    expect(normCpu('Intel(R) Core(TM) i7-8700K CPU @ 3.70GHz')).toBe('core i7-8700k')
    expect(cpuIndexes(CPUS, '13th Gen Intel(R) Core(TM) i7-13700K')).toEqual([1])
  })
  it('placa dedicada e memória', () => {
    expect(pickGpuName(['AMD Radeon(TM) Graphics', 'NVIDIA GeForce RTX 4060 Laptop GPU'])).toBe('NVIDIA GeForce RTX 4060 Laptop GPU')
    expect(pickGpuName(['Intel(R) UHD Graphics 770', 'AMD Radeon RX 7800 XT'])).toBe('AMD Radeon RX 7800 XT')
    expect(pickGpuName([])).toBeNull()
    expect(ramGb(34_250_000_000)).toBe(32)
    expect(ramGb(0)).toBeNull()
  })
})

describe('estatísticas de um port', () => {
  it('acha o build pelo repositório do provider (GitHub ou outro servidor)', () => {
    expect(buildFor(data.builds, ['larpcity/larp', 'git.larpcity.xyz/larpcity/larp'])).toBe('cnf')
    expect(buildFor(data.builds, ['androtim/minixs'])).toBe('minixs')
    expect(buildFor(data.builds, ['larpcity/larpcity-neo'])).toBeNull()
  })
  it('o id do providers.json acha o build que o site publica sem repositório', () => {
    const builds = { ...data.builds, 'victory-bogdy': { name: 'victory-bogdy', repo: null, lab: { score: 92.7 } } }
    expect(buildFor(builds, ['git.gtahub.st/bybogdy/victory-bogdy'])).toBeNull()
    expect(buildFor(builds, ['git.gtahub.st/bybogdy/victory-bogdy'], 'victory-bogdy')).toBe('victory-bogdy')
    expect(statsFor({ ...data, builds }, ['git.gtahub.st/bybogdy/victory-bogdy'], pc, 'victory-bogdy')?.race).toBe(92.7)
    // id que o site não tem: volta ao repositório
    expect(buildFor(data.builds, ['androtim/minixs'], 'sumiu')).toBe('minixs')
    // nem herança do objeto conta como build
    expect(buildFor(data.builds, ['teste/x'], 'constructor')).toBeNull()
  })
  it('FPS médio: o setup deste PC quando há testes suficientes com o mesmo processador e/ou memória; senão, a placa', () => {
    // 3 testes com a placa, o processador e a memória deste PC
    expect(fpsFor(data, 'cnf', pc, 'off')).toEqual({ avg: 32, reports: 3, sameCpu: true, ram: 32 })
    // outro processador: os 4 com a mesma memória
    expect(fpsFor(data, 'cnf', { ...pc, cpu: 'Core i7-13700K' }, 'off')).toEqual({ avg: 36.5, reports: 4, sameCpu: false, ram: 32 })
    // mesmo processador, outra memória: os 3 com o processador
    expect(fpsFor(data, 'cnf', { ...pc, ram: 16 }, 'off')).toEqual({ avg: 32, reports: 3, sameCpu: true, ram: null })
    // memória desconhecida: só o processador conta
    expect(fpsFor(data, 'cnf', { ...pc, ram: null }, 'off')).toEqual({ avg: 32, reports: 3, sameCpu: true, ram: null })
    expect(fpsFor(data, 'cnf', pc, 'on')).toEqual({ avg: 25, reports: 1, sameCpu: false, ram: null })
    // processador fora da lista, 16 GB: os 3 com essa memória
    expect(fpsFor(data, 'ram', { ...pc, cpu: null, ram: 16 }, 'off')).toEqual({ avg: 22, reports: 3, sameCpu: false, ram: 16 })
    // o processador vem antes da memória: com o 5800X3D e 16 GB, os 3 com o processador
    expect(fpsFor(data, 'ram', { ...pc, ram: 16 }, 'off')).toEqual({ avg: 34.7, reports: 3, sameCpu: true, ram: null })
    // 32 GB e o 5800X3D: só 2 testes com os dois; 3 com o processador
    expect(fpsFor(data, 'ram', pc, 'off')).toEqual({ avg: 34.7, reports: 3, sameCpu: true, ram: null })
    // 64 GB e outro processador: ninguém igual, todos os 5 com a placa
    expect(fpsFor(data, 'ram', { ...pc, cpu: null, ram: 64 }, 'off')).toEqual({ avg: 30, reports: 5, sameCpu: false, ram: null })
    expect(fpsFor(data, 'vodka', pc, 'off')).toBeNull()
    expect(fpsFor(data, 'cnf', { ...pc, gpu: null }, 'off')).toBeNull()
  })
  it('% na corrida e recomendado: maior FPS com a placa deste PC (2+ testes); sem isso, o mais à frente', () => {
    const list = [
      { id: 'larp-nvidia', stats: statsFor(data, ['larpcity/larp', 'git.larpcity.xyz/larpcity/larp'], pc) },
      { id: 'minixs', stats: statsFor(data, ['Androtim/MiniXS'], pc) },
      { id: 'vodka', stats: statsFor(data, ['skuza-oss/vodka'], pc) },
      { id: 'neo', stats: statsFor(data, ['larpcity/larpcity-neo'], pc) }
    ]
    expect(list[0].stats?.race).toBe(90.7)
    expect(list[3].stats).toBeNull()
    // MiniXS 42 fps (2 testes) > LarpCity 32 fps
    expect(recommend(list)).toBe('minixs')
    // placa sem testes: vale a corrida
    const semPlaca = list.map((p) => ({ id: p.id, stats: p.stats && { ...p.stats, fps: null } }))
    expect(recommend(semPlaca)).toBe('larp-nvidia')
    expect(recommend([{ id: 'x', stats: null }])).toBeNull()
  })
  it('link do estimador com as peças deste PC', () => {
    expect(fpsPageUrl(data, pc)).toBe('https://portwatch-vi.xyz/fps/#gpu=RTX+5070&cpu=Ryzen+7+5800X3D&ram=32&os=Windows&rt=off')
  })
})
