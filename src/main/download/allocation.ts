import { statSync } from 'node:fs'
import type { Aria2File } from './aria2-rpc'

/** Tamanho do arquivo no disco (0 se ainda não existe). */
export function fileSize(path: string): number {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
}

/**
 * Quanto do disco os arquivos do download ainda vão ocupar: para cada um, o tamanho final menos o
 * que ele já tem no disco (com falloc, o arquivo nasce do tamanho final e isso dá 0).
 */
export function stillToAllocate(files: Pick<Aria2File, 'path' | 'length'>[], sizeOf: (path: string) => number): number {
  let total = 0
  for (const f of files) {
    const length = Number(f.length) || 0
    const onDisk = f.path ? Math.min(sizeOf(f.path), length) : 0
    total += length - onDisk
  }
  return total
}
