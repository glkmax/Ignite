/**
 * Descobre a marca da placa de vídeo para mostrar só os providers que servem nela.
 * Funções puras (pickVendor, parseOverride, vendorIdsFromPnp) são testadas no Vitest;
 * detectGpu() é quem consulta o sistema.
 */
import { execFile } from 'node:child_process'

export type GpuVendor = 'nvidia' | 'amd'

const VENDOR_IDS: Record<number, GpuVendor> = { 0x10de: 'nvidia', 0x1002: 'amd', 0x1022: 'amd' }

/**
 * Vários adaptadores (notebook com placa integrada + dedicada): NVIDIA ganha, porque a integrada AMD
 * aparece junto de uma NVIDIA dedicada em muitos notebooks, e o contrário é raro.
 * Nenhum reconhecido (ex.: só Intel) = null, e a tela mostra todos.
 */
export function pickVendor(vendorIds: number[]): GpuVendor | null {
  const found = new Set(vendorIds.map((id) => VENDOR_IDS[id]).filter(Boolean))
  if (found.has('nvidia')) return 'nvidia'
  if (found.has('amd')) return 'amd'
  return null
}

/** Aceita "nvidia"/"amd" (variável LAUNCHER_GPU, para testar). */
export function parseOverride(v: string | undefined): GpuVendor | null {
  const x = v?.trim().toLowerCase()
  return x === 'nvidia' || x === 'amd' ? x : null
}

/** Ids de fabricante (VEN_xxxx) dos adaptadores, lidos do Windows. Plano B se o Electron não informar. */
export function vendorIdsFromPnp(ids: string[]): number[] {
  return ids.flatMap((id) => {
    const m = /VEN_([0-9A-F]{4})/i.exec(id)
    return m ? [parseInt(m[1], 16)] : []
  })
}

function windowsAdapters(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).PNPDeviceID'],
      { windowsHide: true, timeout: 8000 },
      (err, out) => {
        if (err) return resolve([])
        resolve(
          String(out)
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        )
      }
    )
  })
}

export async function detectGpu(
  getInfo: () => Promise<{ gpuDevice?: { vendorId?: number }[] }>,
  override = process.env.LAUNCHER_GPU
): Promise<GpuVendor | null> {
  const forced = parseOverride(override)
  if (forced) return forced
  try {
    const info = await getInfo()
    const v = pickVendor((info.gpuDevice ?? []).map((d) => d.vendorId ?? 0))
    if (v) return v
  } catch {
    // cai no plano B
  }
  return pickVendor(vendorIdsFromPnp(await windowsAdapters()))
}
