import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { t } from '../../../shared/i18n'

/** Nome do arquivo a partir da URL (sem a query de assinatura do CDN). */
export function fileNameFromUrl(url: string): string {
  const name = decodeURIComponent(basename(new URL(url).pathname))
  const clean = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
  if (!clean) throw new Error(t().download.noFileNameInUrl)
  return clean
}

/**
 * Baixa as URLs em sequência para `dir`. Arquivo já completo é pulado (retomar depois de erro);
 * o que está pela metade recomeça. report(0..1) soma os bytes de todos os arquivos.
 */
export async function downloadAll(urls: string[], dir: string, report: (f: number) => void, signal?: AbortSignal): Promise<void> {
  await mkdir(dir, { recursive: true })
  const n = urls.length
  for (let i = 0; i < n; i++) {
    signal?.throwIfAborted()
    const target = join(dir, fileNameFromUrl(urls[i]))
    const slice = (f: number): void => report((i + f) / n)
    if (await stat(target).then((s) => s.size > 0, () => false)) {
      slice(1)
      continue
    }
    const res = await fetch(urls[i], { redirect: 'follow', signal })
    if (!res.ok || !res.body) {
      const hint = res.status === 403 || res.status === 404 ? t().download.linkExpiredHint : ''
      throw new Error(t().download.downloadFailed(basename(target), res.status, hint))
    }
    const total = Number(res.headers.get('content-length')) || 0
    let got = 0
    const part = `${target}.part`
    const body = Readable.fromWeb(res.body as never)
    body.on('data', (c: Buffer) => {
      got += c.length
      if (total) slice(got / total)
    })
    try {
      await pipeline(body, createWriteStream(part), { signal })
      if (total && got !== total) throw new Error(t().download.incomplete(basename(target), got, total))
      await rename(part, target)
    } catch (err) {
      await rm(part, { force: true })
      throw err
    }
    slice(1)
  }
}
