/**
 * Acesso ao GitHub: lista de releases (com ETag: resposta 304 não gasta o limite de 60 consultas/hora
 * sem login) e download do arquivo da release com progresso.
 * Usa net.fetch do Electron (pilha de rede do Chromium: respeita o proxy do sistema).
 */
import { createWriteStream } from 'node:fs'
import { app, net } from 'electron'
import { mapGithubReleases, type ReleaseInfo } from './releases'

/** Em dev, os testes apontam para um GitHub simulado local. */
function apiBase(): string {
  const override = !app.isPackaged ? process.env.LAUNCHER_GITHUB_API : undefined
  return (override || 'https://api.github.com').replace(/\/+$/, '')
}

const DOWNLOAD_HOSTS = [/^github\.com$/, /\.githubusercontent\.com$/]

function assertDownloadUrl(url: string): void {
  const u = new URL(url)
  if (!app.isPackaged && process.env.LAUNCHER_GITHUB_API && u.hostname === '127.0.0.1') return
  if (u.protocol !== 'https:' || !DOWNLOAD_HOSTS.some((re) => re.test(u.hostname))) {
    throw new Error(`Endereço de download fora do GitHub recusado: ${u.hostname}`)
  }
}

export type ReleasesResult = { notModified: true } | { notModified: false; etag: string | null; releases: ReleaseInfo[] }

export async function fetchReleases(repo: string, etag: string | null): Promise<ReleasesResult> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'game-launcher'
  }
  if (etag) headers['If-None-Match'] = etag
  let res: Response
  try {
    res = await net.fetch(`${apiBase()}/repos/${repo}/releases?per_page=50`, { headers, cache: 'no-store' })
  } catch {
    throw new Error('Sem conexão com o GitHub agora.')
  }
  if (res.status === 304) return { notModified: true }
  if (res.status === 404) throw new Error(`Repositório ${repo} não encontrado no GitHub (ou é privado).`)
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000
    const when = Number.isFinite(reset) && reset > 0 ? new Date(reset).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'mais tarde'
    throw new Error(`O GitHub limitou as consultas deste computador. Tente de novo às ${when}.`)
  }
  if (!res.ok) throw new Error(`O GitHub respondeu ${res.status} para ${repo}.`)
  return { notModified: false, etag: res.headers.get('etag'), releases: mapGithubReleases(await res.json()) }
}

export interface DownloadProgress {
  done: number
  total: number
}

/** Baixa para `dest`, avisando o progresso; aborta pelo signal. */
export async function downloadAsset(
  url: string,
  dest: string,
  expectedSize: number,
  onProgress: (p: DownloadProgress) => void,
  signal: AbortSignal
): Promise<void> {
  assertDownloadUrl(url)
  const res = await net.fetch(url, { headers: { 'User-Agent': 'game-launcher', Accept: 'application/octet-stream' }, signal })
  if (!res.ok || !res.body) throw new Error(`Download falhou (${res.status}).`)
  const total = Number(res.headers.get('content-length')) || expectedSize || 0
  const out = createWriteStream(dest)
  const closed = new Promise<void>((resolve, reject) => {
    out.on('finish', resolve)
    out.on('error', reject)
  })
  let done = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      const { done: end, value } = await reader.read()
      if (end) break
      done += value.byteLength
      if (!out.write(value)) await new Promise((r) => out.once('drain', r))
      onProgress({ done, total })
    }
  } catch (err) {
    out.destroy()
    throw signal.aborted ? new Error('Download cancelado.') : err
  }
  out.end()
  await closed
  if (total && done < total) throw new Error('Download incompleto; tente de novo.')
}
