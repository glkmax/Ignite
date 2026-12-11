/**
 * Apaga a pasta de um port com progresso. Um port pode ter dezenas de milhares de arquivos pequenos (o cache
 * de shaders do VODKA: ~16 mil, 600 MB), e o rm recursivo do Node apaga um por vez, sem dizer quanto falta:
 * a tela ficava só girando. Aqui conta os arquivos, apaga vários de uma vez e avisa o andamento.
 */
import { readdir, rm, unlink } from 'node:fs/promises'
import { join } from 'node:path'

/** Arquivos apagados ao mesmo tempo (o antivírus olha cada um: em paralelo vai bem mais rápido). */
const AT_ONCE = 32

export async function removeTree(dir: string, onProgress: (done: number, total: number) => void = () => undefined): Promise<void> {
  let files: string[]
  try {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true })
    files = entries.filter((e) => !e.isDirectory()).map((e) => join(e.parentPath, e.name))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return
    throw err
  }
  let done = 0
  let next = 0
  onProgress(0, files.length)
  const worker = async (): Promise<void> => {
    while (next < files.length) {
      const file = files[next++]
      // um arquivo preso (o programa do port aberto) fica: o rm do fim diz qual e por quê
      await unlink(file).catch(() => undefined)
      onProgress(++done, files.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, files.length) }, worker))
  // as pastas, vazias agora, e o que tiver sobrado
  await rm(dir, { recursive: true, force: true, maxRetries: 3 })
}
