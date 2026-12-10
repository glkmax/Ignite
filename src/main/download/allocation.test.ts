import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fileSize, stillToAllocate } from './allocation'

describe('espaço que o download ainda vai ocupar', () => {
  const GB = 1024 ** 3
  it('arquivo já reservado inteiro (falloc): retomar não pede espaço de novo', () => {
    // 209 GB reservados, 80 MB baixados: antes pedia 208 GB livres e travava
    const files = [{ path: 'D:/jogo/a.bin', length: String(209 * GB) }]
    expect(stillToAllocate(files, () => 209 * GB)).toBe(0)
  })
  it('arquivo que ainda não existe ou está menor conta o que falta crescer', () => {
    const files = [
      { path: 'a', length: '1000' },
      { path: 'b', length: '500' },
      { path: '', length: '200' }
    ]
    const sizes: Record<string, number> = { a: 1000, b: 120 }
    expect(stillToAllocate(files, (p) => sizes[p] ?? 0)).toBe(0 + 380 + 200)
  })
  it('arquivo maior que o tamanho final não dá número negativo', () => {
    expect(stillToAllocate([{ path: 'a', length: '10' }], () => 99)).toBe(0)
  })
  it('fileSize lê o tamanho do disco e dá 0 se não existe', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aloc-'))
    writeFileSync(join(dir, 'x'), 'abcde')
    expect(fileSize(join(dir, 'x'))).toBe(5)
    expect(fileSize(join(dir, 'nao'))).toBe(0)
  })
})
