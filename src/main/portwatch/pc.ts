/**
 * Placa de vídeo, processador e memória deste PC, pelos nomes que o Windows dá (para comparar com os
 * testes do PortWatch). LAUNCHER_PC_GPU / LAUNCHER_PC_CPU / LAUNCHER_PC_RAM trocam o que foi lido (testes).
 */
import { execFile } from 'node:child_process'
import { totalmem } from 'node:os'
import type { PcSpecs } from './portwatch'

/** Com placa integrada e dedicada, a dedicada: NVIDIA, depois Radeon RX / Arc, depois a primeira. */
export function pickGpuName(names: string[]): string | null {
  const list = names.map((n) => n.trim()).filter(Boolean)
  return (
    list.find((n) => /nvidia/i.test(n)) ??
    list.find((n) => /radeon\s+(rx|pro|ai)\b/i.test(n)) ??
    list.find((n) => /\barc\b/i.test(n)) ??
    list[0] ??
    null
  )
}

/** Memória em GB como as pessoas falam (31,9 → 32). */
export function ramGb(bytes: number): number | null {
  if (!(bytes > 0)) return null
  return Math.max(1, Math.round(bytes / 1024 ** 3))
}

function query(): Promise<{ gpus: string[]; cpu: string | null }> {
  const script =
    "(Get-CimInstance Win32_VideoController).Name | ForEach-Object { 'GPU:' + $_ }; " +
    "(Get-CimInstance Win32_Processor | Select-Object -First 1).Name | ForEach-Object { 'CPU:' + $_ }"
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', script], { windowsHide: true, timeout: 10000 }, (err, out) => {
      if (err) return resolve({ gpus: [], cpu: null })
      const lines = String(out).split(/\r?\n/).map((l) => l.trim())
      resolve({
        gpus: lines.filter((l) => l.startsWith('GPU:')).map((l) => l.slice(4)),
        cpu: lines.find((l) => l.startsWith('CPU:'))?.slice(4).trim() || null
      })
    })
  })
}

export async function detectPc(env = process.env): Promise<PcSpecs> {
  const read = env.LAUNCHER_PC_GPU && env.LAUNCHER_PC_CPU ? { gpus: [], cpu: null } : await query()
  const ram = Number(env.LAUNCHER_PC_RAM)
  return {
    gpu: env.LAUNCHER_PC_GPU?.trim() || pickGpuName(read.gpus),
    cpu: env.LAUNCHER_PC_CPU?.trim() || read.cpu,
    ram: ram > 0 ? ram : ramGb(totalmem())
  }
}
