/**
 * Ícone de cada port, tirado do repositório dele: o arquivo que o providers.json aponta em `icon` (o VODKA
 * tem o do launcher no repo) ou, sem ele, o avatar do dono do repositório (a imagem que o próprio repo
 * mostra), no GitHub ou num servidor Gitea/Forgejo. Cada fonte do port (a principal e as reservas) dá um
 * endereço; vale o primeiro que trouxer imagem. Fica guardado em disco e é conferido de novo a cada 7 dias;
 * sem rede, vale o guardado.
 *
 * A tela pede a imagem pelo `port:icon` só quando a chave muda (a imagem não vai em cada estado).
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProviderConfig, RepoSource } from './config'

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

/** Um endereço de ícone e a fonte de onde ele vem (o download só pode sair do servidor dela). */
export interface IconCandidate {
  url: string
  source: RepoSource
}

/** O ícone que uma fonte oferece: o arquivo `icon` do repo ou o avatar do dono. */
export function iconUrlOf(source: RepoSource, icon: string | null): string {
  const owner = encodeURIComponent(source.path.split('/')[0])
  const file = icon?.split('/').map(encodeURIComponent).join('/')
  if (source.kind === 'github') {
    if (file) return `https://raw.githubusercontent.com/${source.path}/HEAD/${file}`
    // tamanho 2x do maior lugar onde aparece (48px na ficha)
    // github.com/<dono>.png leva ao avatar no tamanho pedido (o endereço direto ignora o tamanho)
    return `https://github.com/${owner}.png?size=96`
  }
  // Gitea/Forgejo: o arquivo pela API (ramo padrão) e o avatar pela rota que redireciona para ele
  if (file) return `${source.origin}/api/v1/repos/${source.path}/raw/${file}`
  return `${source.origin}/user/avatar/${owner}/96`
}

/** Os ícones possíveis do port, na ordem das fontes: a principal primeiro, depois as reservas. */
export function iconCandidates(c: ProviderConfig): IconCandidate[] {
  const sources = c.sources?.length ? c.sources.map((s) => s.source) : [c.source]
  const seen = new Set<string>()
  const out: IconCandidate[] = []
  for (const source of sources) {
    const url = iconUrlOf(source, c.icon)
    if (!seen.has(url)) out.push({ url, source })
    seen.add(url)
  }
  return out
}

/** O ícone da fonte principal (o primeiro que o Ignite tenta). */
export function iconUrl(c: ProviderConfig): string {
  return iconCandidates(c)[0].url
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

export type FetchIcon = (url: string, source: RepoSource) => Promise<{ type: string | null; bytes: Buffer }>

export class PortIcons {
  /** url → o guardado */
  private stored = new Map<string, Stored & { file: string }>()
  private busy = new Set<string>()
  /** url → quando falhou (só em memória): não tenta de novo antes de FRESH_MS, passa para a próxima fonte */
  private failed = new Map<string, number>()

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

  /** O guardado da primeira fonte que tem imagem. */
  private best(c: ProviderConfig): (Stored & { file: string }) | undefined {
    for (const { url } of iconCandidates(c)) {
      const s = this.stored.get(url)
      if (s) return s
    }
    return undefined
  }

  /** Chave do ícone guardado (muda quando a imagem muda); null = ainda não há. */
  key(c: ProviderConfig): string | null {
    const s = this.best(c)
    return s ? `${PortIcons.hash(s.url)}-${s.at}` : null
  }

  /** A imagem como data URL (a tela só aceita imagem de dentro do app ou data:). */
  dataUrl(c: ProviderConfig): string | null {
    const s = this.best(c)
    if (!s) return null
    try {
      return `data:${s.type};base64,${readFileSync(s.file).toString('base64')}`
    } catch {
      return null
    }
  }

  /** Baixa o que falta ou venceu, em segundo plano; um erro deixa o guardado (ou a inicial) como está. */
  async refresh(configs: ProviderConfig[]): Promise<void> {
    // ports com as mesmas fontes (Larp NVIDIA e AMD) procuram uma vez só
    const lists = new Map<string, IconCandidate[]>()
    for (const c of configs) {
      const list = iconCandidates(c)
      lists.set(list.map((x) => x.url).join('\n'), list)
    }
    await Promise.all([...lists.values()].map((list) => this.refreshOne(list)))
  }

  /** Vai pelas fontes em ordem até achar uma com imagem em dia; a que falha cede a vez à próxima. */
  private async refreshOne(list: IconCandidate[]): Promise<void> {
    for (const cand of list) {
      const s = this.stored.get(cand.url)
      if (s && this.now() - s.at <= FRESH_MS) return
      if (this.busy.has(cand.url)) return // outro port já está buscando esta
      const failedAt = this.failed.get(cand.url)
      if (!s && failedAt !== undefined && this.now() - failedAt <= FRESH_MS) continue
      if (await this.fetchOne(cand)) return
      if (s) return // vencida, mas sem rede: fica a guardada desta fonte
    }
  }

  private async fetchOne({ url, source }: IconCandidate): Promise<boolean> {
    this.busy.add(url)
    try {
      const { type, bytes } = await this.fetchIcon(url, source)
      const kind = imageType(type, url)
      if (!kind || bytes.length === 0 || bytes.length > MAX_BYTES) {
        this.failed.set(url, this.now())
        return false
      }
      mkdirSync(this.dir, { recursive: true })
      const base = join(this.dir, PortIcons.hash(url))
      const s: Stored = { url, type: kind, at: this.now() }
      await writeFile(`${base}.img`, bytes)
      await writeFile(`${base}.json`, JSON.stringify(s))
      this.stored.set(url, { ...s, file: `${base}.img` })
      this.failed.delete(url)
      this.onChange()
      return true
    } catch {
      // sem rede ou sem a imagem: fica o guardado (ou a próxima fonte)
      this.failed.set(url, this.now())
      return false
    } finally {
      this.busy.delete(url)
    }
  }
}
