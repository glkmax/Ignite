/**
 * Releases do GitHub reduzidas ao que o launcher usa. Funções puras (testadas no Vitest).
 */
import { matchAsset } from './config'

export interface ReleaseAsset {
  name: string
  url: string
  size: number
  /** SHA-256 que o GitHub calcula do arquivo ("digest": "sha256:..."), em hexadecimal; ausente em releases antigas e no Gitea */
  digest?: string
}

export interface ReleaseInfo {
  tag: string
  name: string
  publishedAt: string
  prerelease: boolean
  assets: ReleaseAsset[]
  /** texto da release (changelog, markdown do GitHub); cortado em 40 mil caracteres */
  notes: string
  /** página da release no mesmo servidor do repositório; null se a API mandou outro endereço */
  url: string | null
}

const NOTES_MAX = 40_000

/**
 * Converte a resposta de GET /repos/{dono}/{repo}/releases (GitHub, Gitea e Forgejo têm o mesmo formato);
 * ignora rascunhos e itens malformados. `origin` = servidor das páginas das releases.
 */
export function mapGithubReleases(json: unknown, origin = 'https://github.com'): ReleaseInfo[] {
  if (!Array.isArray(json)) return []
  const out: ReleaseInfo[] = []
  for (const r of json as Record<string, unknown>[]) {
    if (!r || r.draft === true || typeof r.tag_name !== 'string') continue
    const assets = Array.isArray(r.assets) ? (r.assets as Record<string, unknown>[]) : []
    out.push({
      tag: r.tag_name,
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : r.tag_name,
      publishedAt: typeof r.published_at === 'string' ? r.published_at : typeof r.created_at === 'string' ? r.created_at : '',
      prerelease: r.prerelease === true,
      assets: assets
        .filter((a) => typeof a?.name === 'string' && typeof a?.browser_download_url === 'string')
        .map((a) => ({
          name: a.name as string,
          url: a.browser_download_url as string,
          size: typeof a.size === 'number' ? a.size : 0,
          ...(typeof a.digest === 'string' && /^sha256:[a-f0-9]{64}$/i.test(a.digest) ? { digest: a.digest.slice(7).toLowerCase() } : {})
        })),
      notes: typeof r.body === 'string' ? r.body.slice(0, NOTES_MAX) : '',
      url: typeof r.html_url === 'string' && r.html_url.startsWith(`${origin}/`) ? r.html_url : null
    })
  }
  // mais nova primeiro, pela data de publicação (a ordem da API segue a criação da tag)
  return out.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
}

/** Versões que o jogador vê: com a caixa de pre-release desmarcada, só as estáveis. */
export function visibleReleases(list: ReleaseInfo[], showPrerelease: boolean): ReleaseInfo[] {
  return showPrerelease ? list : list.filter((r) => !r.prerelease)
}

export function latestRelease(list: ReleaseInfo[], showPrerelease: boolean): ReleaseInfo | null {
  return visibleReleases(list, showPrerelease)[0] ?? null
}

/** Há atualização quando a mais nova visível foi publicada depois da instalada. */
export function hasUpdate(installed: { tag: string; publishedAt: string } | null, latest: ReleaseInfo | null): boolean {
  if (!installed || !latest) return false
  if (latest.tag === installed.tag) return false
  return latest.publishedAt > installed.publishedAt
}

/**
 * Arquivos de soma SHA-256 publicados junto, na ordem em que vale tentar: "<arquivo>.sha256", um
 * SHA256SUMS(.txt) e outros "sha256*.txt" (ex.: sha256.txt e sha256-amd.txt, um por pacote). Um arquivo
 * de somas só serve se listar o nome do pacote (checksumFor).
 */
export function checksumAssets(release: ReleaseInfo, assetName: string): ReleaseAsset[] {
  const low = (s: string): string => s.toLowerCase()
  const own = release.assets.filter((a) => low(a.name) === low(`${assetName}.sha256`))
  const sums = release.assets.filter((a) => /^sha256sums(\.txt)?$/i.test(a.name))
  const other = release.assets.filter((a) => /^sha256[\w.-]*\.txt$/i.test(a.name) && !sums.includes(a))
  return [...own, ...sums, ...other]
}

/** O primeiro de checksumAssets. null = não há. */
export function pickChecksumAsset(release: ReleaseInfo, assetName: string): ReleaseAsset | null {
  return checksumAssets(release, assetName)[0] ?? null
}

/**
 * Lê o hash de `assetName` num arquivo de somas ("<hash>  <nome>", "<hash> *<nome>" ou só "<hash>"
 * quando é o .sha256 do próprio arquivo). null = o arquivo não lista esse nome.
 */
export function checksumFor(text: string, assetName: string, single: boolean): string | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  for (const line of lines) {
    const m = line.match(/^([a-f0-9]{64})(?:\s+\*?(.+))?$/i)
    if (!m) continue
    if (m[2] ? m[2].trim().split(/[\\/]/).pop()!.toLowerCase() === assetName.toLowerCase() : single) return m[1].toLowerCase()
  }
  return null
}

/** Escolhe o arquivo da release pelo curinga do providers.json. */
/** Pacote de outro sistema ("-linux.zip", "_macos_", ".darwin."): o launcher só roda no Windows. */
const OTHER_OS = /(^|[-_.\s])(linux|macos|mac|osx|darwin)([-_.\s]|$)/i

/**
 * Arquivo da release que bate com o curinga. Pacotes de Linux/macOS ficam de fora, a menos que o
 * próprio curinga peça (ex.: Clancy-*.zip não pega Clancy-1.7.0-linux.zip).
 * When several files match, the shortest name wins: the full package is the base name and the
 * variants add to it (LarpMoreBetter-*.zip picks LarpMoreBetter-0.8.1.zip, not ...-0.8.1-dropin-from-0.8.0.zip).
 */
export function pickAsset(release: ReleaseInfo, pattern: string): ReleaseAsset | null {
  const otherOsWanted = OTHER_OS.test(pattern)
  const hits = release.assets.filter((a) => matchAsset(pattern, a.name) && (otherOsWanted || !OTHER_OS.test(a.name)))
  return hits.reduce<ReleaseAsset | null>((best, a) => (!best || a.name.length < best.name.length ? a : best), null)
}
