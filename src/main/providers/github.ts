/**
 * Acesso ao GitHub (ou a um Gitea/Forgejo, mesma API): lista de releases (com ETag: resposta 304 não gasta o limite de 60 consultas/hora
 * sem login) e download do arquivo da release com progresso.
 * Usa net.fetch do Electron (pilha de rede do Chromium: respeita o proxy do sistema).
 */
import { createWriteStream, type WriteStream } from 'node:fs'
import { app, net } from 'electron'
import type { RepoSource } from './config'
import { mapGithubReleases, type ReleaseInfo } from './releases'
import { getLocale, t } from '../../shared/i18n'

/** Em dev, os testes apontam para um GitHub simulado local. */
function apiBase(): string {
  const override = !app.isPackaged ? process.env.LAUNCHER_GITHUB_API : undefined
  return (override || 'https://api.github.com').replace(/\/+$/, '')
}

const DOWNLOAD_HOSTS = [/^github\.com$/, /\.githubusercontent\.com$/]

/** Só baixa do GitHub ou do próprio servidor do repositório (o providers.json escolhe o servidor). */
function assertDownloadUrl(url: string, source: RepoSource): void {
  const u = new URL(url)
  if (!app.isPackaged && u.hostname === '127.0.0.1') return
  const github = source.kind === 'github' && DOWNLOAD_HOSTS.some((re) => re.test(u.hostname))
  const same = source.kind === 'gitea' && u.origin === source.origin
  if (u.protocol !== 'https:' || !(github || same)) {
    throw new Error(t().portsConfig.net.downloadOutsideServer(u.hostname))
  }
}

/**
 * Baixa o ícone de um port (arquivo do repo ou avatar do dono), do GitHub ou do próprio servidor Gitea da
 * fonte, como os pacotes. Com o GitHub simulado dos testes, não sai para a rede: o port fica com a inicial.
 */
export async function fetchPortIcon(url: string, source: RepoSource): Promise<{ type: string | null; bytes: Buffer }> {
  if (!app.isPackaged && process.env.LAUNCHER_GITHUB_API) throw new Error('offline (testes)')
  assertDownloadUrl(url, source)
  const res = await net.fetch(url, { headers: { 'User-Agent': 'game-launcher' }, signal: AbortSignal.timeout(15000) })
  if (!res.ok) throw new Error(`${res.status}`)
  // o redirecionamento (avatar) também tem que ficar no mesmo servidor
  assertDownloadUrl(res.url || url, source)
  return { type: res.headers.get('content-type'), bytes: Buffer.from(await res.arrayBuffer()) }
}

function releasesUrl(source: RepoSource): string {
  if (source.kind === 'github') return `${apiBase()}/repos/${source.path}/releases?per_page=50`
  return `${source.origin}/api/v1/repos/${source.path}/releases?limit=50`
}

/** Servidor citado nas mensagens; null = GitHub (cada idioma escreve do seu jeito). */
function siteName(source: RepoSource): string | null {
  return source.kind === 'github' ? null : new URL(source.origin).host
}

/** O GitHub limitou as consultas: `retryAt` (ms) diz quando liberar de novo. */
export class RateLimitError extends Error {
  constructor(
    message: string,
    readonly retryAt: number
  ) {
    super(message)
  }
}

export type ReleasesResult = { notModified: true } | { notModified: false; etag: string | null; releases: ReleaseInfo[] }

export async function fetchReleases(source: RepoSource, etag: string | null): Promise<ReleasesResult> {
  const repo = source.path
  const site = siteName(source)
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'game-launcher'
  }
  if (etag) headers['If-None-Match'] = etag
  let res: Response
  try {
    res = await net.fetch(releasesUrl(source), { headers, cache: 'no-store' })
  } catch {
    throw new Error(t().portsConfig.net.noConnection(site))
  }
  if (res.status === 304) return { notModified: true }
  if (res.status === 404) throw new Error(t().portsConfig.net.repoNotFound(repo, site))
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000
    const ok = Number.isFinite(reset) && reset > 0
    const when = ok ? new Date(reset).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) : null
    throw new RateLimitError(t().portsConfig.net.rateLimited(when), ok ? reset : Date.now() + 60 * 60 * 1000)
  }
  if (!res.ok) throw new Error(t().portsConfig.net.httpError(site, res.status, repo))
  return { notModified: false, etag: res.headers.get('etag'), releases: mapGithubReleases(await res.json(), source.origin) }
}

/**
 * Endereço final de github.com/<repo>/releases/latest: a página da release mais nova (estável). Não usa a API,
 * então funciona quando o GitHub limitou as consultas deste computador.
 */
export function latestReleasePage(repo: string): Promise<string> {
  if (!app.isPackaged && process.env.LAUNCHER_GITHUB_API) return Promise.reject(new Error('offline (testes)'))
  // o net.fetch do Electron não diz para onde redirecionou (url vazia) e cancela o redirect manual: o
  // net.request avisa o destino no evento "redirect"
  return new Promise((resolve, reject) => {
    const req = net.request({ url: `https://github.com/${repo}/releases/latest`, method: 'HEAD', redirect: 'manual' })
    req.setHeader('User-Agent', 'game-launcher')
    const timer = setTimeout(() => {
      req.abort()
      reject(new Error(t().portsConfig.net.noConnection(null)))
    }, 15000)
    req.on('redirect', (_status, _method, url) => {
      clearTimeout(timer)
      req.abort()
      resolve(url)
    })
    // sem redirecionamento: o repositório não existe (404) ou não tem release
    req.on('response', (res) => {
      clearTimeout(timer)
      reject(new Error(t().portsConfig.net.httpError(null, res.statusCode, repo)))
    })
    req.on('error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
    req.end()
  })
}

/** Texto pequeno de uma release (o arquivo de somas SHA-256). */
export async function fetchSmallText(url: string, source: RepoSource): Promise<string> {
  assertDownloadUrl(url, source)
  const text = await withRetry(async () => {
    try {
      const res = await net.fetch(url, { headers: { 'User-Agent': 'game-launcher' }, cache: 'no-store', signal: AbortSignal.timeout(RETRY.stallMs) })
      if (!res.ok) throw httpFailure(res.status, source, t().portsConfig.net.checksumDownloadFailed(res.status))
      return await res.text()
    } catch (err) {
      if (err instanceof TransientError || !(isNetworkError(err) || (err as Error).name === 'TimeoutError')) throw err
      throw new TransientError(t().portsConfig.net.serverTrouble(siteName(source), null))
    }
  })
  if (text.length > 64 * 1024) throw new Error(t().portsConfig.net.checksumTooLarge)
  return text
}

/** Bytes [start, end) of a release file; null if the server ignores the range (would send the whole file). */
export async function fetchRange(url: string, source: RepoSource, start: number, end: number): Promise<Buffer | null> {
  assertDownloadUrl(url, source)
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 20000)
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': 'game-launcher', Range: `bytes=${start}-${end - 1}` }, signal: abort.signal, cache: 'no-store' })
    if (res.status === 200) {
      abort.abort()
      return null
    }
    if (res.status !== 206) throw new Error(t().portsConfig.net.downloadFailed(res.status))
    const bytes = Buffer.from(await res.arrayBuffer())
    return bytes.length === end - start ? bytes : null
  } finally {
    clearTimeout(timer)
  }
}

export interface DownloadProgress {
  done: number
  total: number
}

/** A struggling server is tried again: waits between attempts in a row without progress, and how long silence is tolerated. */
export const RETRY = { delaysMs: [2000, 4000, 8000, 15000], stallMs: 30000 }

/** Worth trying again: the server failed (5xx, 408, 429), cut the transfer or went silent. */
class TransientError extends Error {}

function httpFailure(status: number, source: RepoSource, message: string): Error {
  return status >= 500 || status === 408 || status === 429 ? new TransientError(t().portsConfig.net.serverTrouble(siteName(source), status)) : new Error(message)
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const finish = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      done()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish)
    if (signal?.aborted) finish()
  })
}

/** Runs `attempt` until it works, fails for good, or fails too many times in a row with no progress. */
async function withRetry<T>(attempt: () => Promise<T>, progress: () => number = () => 0, signal?: AbortSignal): Promise<T> {
  let failures = 0
  for (;;) {
    const before = progress()
    try {
      return await attempt()
    } catch (err) {
      if (signal?.aborted || !(err instanceof TransientError)) throw err
      failures = progress() > before ? 1 : failures + 1
      if (failures > RETRY.delaysMs.length) throw err
      await wait(RETRY.delaysMs[failures - 1], signal)
      if (signal?.aborted) throw new Error(t().portsConfig.net.downloadCanceled)
    }
  }
}

/**
 * Baixa para `dest`, avisando o progresso; aborta pelo signal. A server that fails midway is tried again,
 * continuing from the bytes already on disk when it can.
 */
export async function downloadAsset(
  url: string,
  source: RepoSource,
  dest: string,
  expectedSize: number,
  onProgress: (p: DownloadProgress) => void,
  signal: AbortSignal
): Promise<void> {
  assertDownloadUrl(url, source)
  let done = 0
  let etag: string | null = null

  const attempt = async (): Promise<void> => {
    const abort = new AbortController()
    const cancel = (): void => abort.abort()
    signal.addEventListener('abort', cancel)
    if (signal.aborted) cancel()
    let stall = setTimeout(cancel, RETRY.stallMs)
    const alive = (): void => {
      clearTimeout(stall)
      stall = setTimeout(cancel, RETRY.stallMs)
    }
    let out: WriteStream | null = null
    let diskError: Error | null = null
    try {
      const headers: Record<string, string> = { 'User-Agent': 'game-launcher', Accept: 'application/octet-stream' }
      // If-Range: a file replaced meanwhile comes whole (200) instead of being glued to the old part
      if (done > 0 && etag) Object.assign(headers, { Range: `bytes=${done}-`, 'If-Range': etag })
      const res = await net.fetch(url, { headers, signal: abort.signal, cache: 'no-store' })
      if (!res.ok || !res.body) throw httpFailure(res.status, source, t().portsConfig.net.downloadFailed(res.status))
      const resumed = res.status === 206 && res.headers.get('content-range')?.startsWith(`bytes ${done}-`) === true
      if (res.status === 206 && !resumed) {
        etag = null
        throw new TransientError(t().portsConfig.net.downloadIncomplete)
      }
      if (!resumed) done = 0
      const tag = res.headers.get('etag')
      etag = tag && !tag.startsWith('W/') ? tag : null
      const length = Number(res.headers.get('content-length'))
      const total = (length ? done + length : 0) || expectedSize || 0

      const file = createWriteStream(dest, { flags: resumed ? 'a' : 'w' })
      out = file
      const closed = new Promise<void>((resolve) => file.on('close', resolve))
      file.on('error', (err) => {
        diskError = err
        cancel()
      })
      const reader = res.body.getReader()
      try {
        for (;;) {
          const { done: end, value } = await reader.read()
          if (end) break
          alive()
          await new Promise<void>((resolve, reject) => file.write(value, (err) => (err ? reject(err) : resolve())))
          done += value.byteLength
          onProgress({ done, total })
        }
      } finally {
        file.end()
        await closed
      }
      if (total && done < total) throw new TransientError(t().portsConfig.net.downloadIncomplete)
    } catch (err) {
      if (signal.aborted) throw new Error(t().portsConfig.net.downloadCanceled)
      if (diskError) throw diskError
      if (err instanceof TransientError || (err as NodeJS.ErrnoException).syscall || (out === null && !isNetworkError(err))) throw err
      throw new TransientError(t().portsConfig.net.serverTrouble(siteName(source), null))
    } finally {
      clearTimeout(stall)
      signal.removeEventListener('abort', cancel)
    }
  }
  await withRetry(attempt, () => done, signal)
}

/** What net.fetch rejects with: "net::ERR_...", or the abort of a silent connection. */
function isNetworkError(err: unknown): boolean {
  const e = err as Error
  return e.name === 'AbortError' || e.name === 'TypeError' || /net::ERR_/.test(e.message)
}
