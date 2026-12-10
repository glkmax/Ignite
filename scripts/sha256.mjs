// Grava <arquivo>.sha256 ao lado de cada zip do launcher em dist/ (o auto update confere a soma).
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(import.meta.dirname, '..', 'dist')
const zips = readdirSync(dist).filter((f) => /^IgniteLauncher-.+-win-x64\.zip$/.test(f))
if (!zips.length) {
  console.error('Nenhum IgniteLauncher-*-win-x64.zip em dist/. Rode pnpm build:win antes.')
  process.exit(1)
}
for (const f of zips) {
  const sum = createHash('sha256').update(readFileSync(join(dist, f))).digest('hex')
  writeFileSync(join(dist, `${f}.sha256`), `${sum}  ${f}\n`)
  console.log(`${sum}  ${f}`)
}
