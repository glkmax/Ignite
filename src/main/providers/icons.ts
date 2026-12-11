/**
 * Ícone de cada port, tirado do repositório dele: o arquivo que o providers.json aponta em `icon` (o VODKA
 * tem o do launcher no repo) ou, sem ele, o avatar do dono do repositório no GitHub (a imagem que o próprio
 * repo mostra). Fica guardado em disco e é conferido de novo a cada 7 dias; sem rede, vale o guardado.
 *
 * A tela pede a imagem pelo `port:icon` só quando a chave muda (a imagem não vai em cada estado).
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProviderConfig } from './config'

/** Quanto tempo o guardado vale antes de conferir de novo. */
const FRESH_MS = 7 * 24 * 60 * 60 * 1000
/** Maior imagem aceita (um .ico com vários tamanhos passa de 100 KB). */
const MAX_BYTES = 1024 * 1024
const TYPES: Record<string, string> = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/webp': 'image/webp',
  'image/gif': 'image/gif',
  'image/x-icon': 'image/x-icon',
  'image/vnd.microsoft.icon': 'image/x-icon'
}

/** De onde vem o ícone do port; null = sem como saber (repositório fora do GitHub sem `icon`). */
export function iconUrl(c: ProviderConfig): string | null {
  if (c.source.kind !== 'github') return null
  if (c.icon) return `https://raw.githubusercontent.com/${c.source.path}/HEAD/${c.icon.split('/').map(encodeURIComponent).join('/')}`
  // tamanho 2x do maior lugar onde aparece (48px na ficha)
  // github.com/<dono>.png leva ao avatar no tamanho pedido (o endereço direto ignora o tamanho)
  return `https://github.com/${encodeURIComponent(c.source.path.split('/')[0])}.png?size=96`
}

/** O tipo pelo cabeçalho; o .ico do raw.githubusercontent vem como octet-stream: vale a extensão. */
export function imageType(contentType: string | null, url: string): string | null {
  const ct = (contentType ?? '').split(';')[0].trim().toLowerCase()
  if (TYPES[ct]) return TYPES[ct]
  if (ct === 'application/octet-stream' || ct === 'text/plain' || ct === '') {
    const ext = /\.(png|jpe?g|webp|gif|ico)(?:$|\?)/i.exec(new URL(url).pathname)?.[1].toLowerCase()
    const byExt: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon' }
    return ext ? (byExt[ext] ?? null) : null
  }
  return null
}

interface Stored {
  url: string
  type: string
  at: number
}

export type FetchIcon = (url: string) => Promise<{ type: string | null; bytes: Buffer }>

export class PortIcons {
  /** url → o guardado */
  private stored = new Map<string, Stored & { file: string }>()
  private busy = new Set<string>()

  constructor(
    private readonly dir: string,
    private readonly fetchIcon: FetchIcon,
    private readonly onChange: () => void,
    private readonly now: () => number = Date.now
  ) {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      try {
        const s = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Stored
        const file = join(dir, name.replace(/\.json$/, '.img'))
        if (typeof s.url === 'string' && typeof s.type === 'string' && existsSync(file)) this.stored.set(s.url, { ...s, file })
      } catch {
        // guardado estragado: baixa de novo
      }
    }
  }

  private static hash(url: string): string {
    return createHash('sha1').update(url).digest('hex').slice(0, 16)
  }

  /** Chave do ícone guardado (muda quando a imagem muda); null = ainda não há. */
  key(c: ProviderConfig): string | null {
    const url = iconUrl(c)
    const s = url ? this.stored.get(url) : undefined
    return s ? `${PortIcons.hash(s.url)}-${s.at}` : null
  }

  /** A imagem como data URL (a tela só aceita imagem de dentro do app ou data:). */
  dataUrl(c: ProviderConfig): string | null {
    const url = iconUrl(c)
    const s = url ? this.stored.get(url) : undefined
    if (!s) return null
    try {
      return `data:${s.type};base64,${readFileSync(s.file).toString('base64')}`
    } catch {
      return null
    }
  }

  /** Baixa o que falta ou venceu, em segundo plano; um erro deixa o guardado (ou a inicial) como está. */
  async refresh(configs: ProviderConfig[]): Promise<void> {
    const urls = [...new Set(configs.map(iconUrl).filter((u): u is string => u !== null))]
    const due = urls.filter((u) => {
      const s = this.stored.get(u)
      return !this.busy.has(u) && (!s || this.now() - s.at > FRESH_MS)
    })
    await Promise.all(due.map((u) => this.fetchOne(u)))
  }

  private async fetchOne(url: string): Promise<void> {
    this.busy.add(url)
    try {
      const { type, bytes } = await this.fetchIcon(url)
      const kind = imageType(type, url)
      if (!kind || bytes.length === 0 || bytes.length > MAX_BYTES) return
      mkdirSync(this.dir, { recursive: true })
      const base = join(this.dir, PortIcons.hash(url))
      const s: Stored = { url, type: kind, at: this.now() }
      await writeFile(`${base}.img`, bytes)
      await writeFile(`${base}.json`, JSON.stringify(s))
      this.stored.set(url, { ...s, file: `${base}.img` })
      this.onChange()
    } catch {
      // sem rede ou sem a imagem: fica o guardado
    } finally {
      this.busy.delete(url)
    }
  }
}
