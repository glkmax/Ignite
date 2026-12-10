import { existsSync } from 'node:fs'
import { statfs } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

/**
 * Espaço livre no disco de uma pasta, mesmo que ela ainda não exista (sobe até achar uma que existe).
 * null = não deu para medir (rede, permissão); quem chama segue sem bloquear.
 */
export async function freeSpace(dir: string): Promise<number | null> {
  let d = resolve(dir)
  for (;;) {
    if (existsSync(d)) {
      try {
        const st = await statfs(d)
        return Number(st.bavail) * Number(st.bsize)
      } catch {
        return null
      }
    }
    const up = dirname(d)
    if (up === d) return null
    d = up
  }
}
