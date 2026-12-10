import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

/** SHA-256 de um arquivo (hex minúsculo), lendo em partes: zips de port passam de 100 MB. */
export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(file)
      .on('data', (d) => hash.update(d))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}
