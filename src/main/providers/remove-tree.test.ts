import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { removeTree } from './remove-tree'

describe('removeTree', () => {
  it('apaga pastas e arquivos e conta o andamento até o total', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'port-'))
    for (let i = 0; i < 50; i++) {
      const sub = join(dir, 'cache', String(i % 5))
      mkdirSync(sub, { recursive: true })
      writeFileSync(join(sub, `${i}.bin`), 'x')
    }
    mkdirSync(join(dir, 'vazia'))
    writeFileSync(join(dir, 'vodka.exe'), '')
    const seen: [number, number][] = []
    await removeTree(dir, (d, t) => seen.push([d, t]))
    expect(existsSync(dir)).toBe(false)
    expect(seen[0]).toEqual([0, 51])
    expect(seen.at(-1)).toEqual([51, 51])
  })
  it('pasta que não existe: nada a fazer', async () => {
    await expect(removeTree(join(tmpdir(), 'nao-existe-port-xyz'))).resolves.toBeUndefined()
  })
})
