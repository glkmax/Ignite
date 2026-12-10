import { describe, expect, it } from 'vitest'
import { buildFor, cpuIndexes, fpsFor, fpsPageUrl, gpuIndexes, gpuLabel, normCpu, normGpu, recommend, statsFor, type PortwatchData } from './portwatch'
import { pickGpuName, ramGb } from './pc'

// recorte do formato real: data/community.json (builds) e api/lab/samples
const GPUS = ['RTX 5070', 'RX 7800 XT', 'RTX 3060 12GB', 'RTX 3060 8GB', 'RTX 4060 Laptop', 'Radeon 8060S', 'Arc B580']
const CPUS = ['Ryzen 7 5800X3D', 'Core i7-13700K', 'Ryzen 5 5600']
const row = (gpu: number, cpu: number, fps: number, reached = 5, os = 1): number[] => [gpu, cpu, 32, os, reached, fps, fps * 0.6, 0]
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
      { id: 'vodka', modes: { off: [row(1, 0, 27)], on: [] } }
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
  it('FPS médio: o setup deste PC quando há testes suficientes com o mesmo processador; senão, a placa', () => {
    expect(fpsFor(data, 'cnf', pc, 'off')).toEqual({ avg: 32, reports: 3, sameCpu: true })
    expect(fpsFor(data, 'cnf', { ...pc, cpu: 'Core i7-13700K' }, 'off')).toEqual({ avg: 36.5, reports: 4, sameCpu: false })
    expect(fpsFor(data, 'cnf', pc, 'on')).toEqual({ avg: 25, reports: 1, sameCpu: false })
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
