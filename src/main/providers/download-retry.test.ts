/** Downloads from a server that fails midway: tried again, continuing from what is on disk. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { isPackaged: false }, net: { fetch: (url: string, init: RequestInit) => fetch(url, init) } }))
const { downloadAsset, fetchSmallText, RETRY } = await import('./github')

const body = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251))
const source = { kind: 'gitea' as const, origin: 'https://git.example.org', path: 'a/b', web: 'https://git.example.org/a/b' }
type Step = (req: IncomingMessage, res: ServerResponse) => void
let server: Server
let steps: Step[]
let ranges: (string | undefined)[]
let dir: string
let url: string

const fail =
  (status: number): Step =>
  (_req, res) =>
    res.writeHead(status).end('serve content: unable to read')
/** sends `n` bytes, then drops the connection or goes silent */
const partial =
  (n: number, then: 'drop' | 'hang', etag = '"v1"'): Step =>
  (_req, res) => {
    res.writeHead(200, { 'content-length': body.length, etag })
    res.write(body.subarray(0, n), () => then === 'drop' && setTimeout(() => res.destroy(), 20))
  }
const serve =
  (etag = '"v1"'): Step =>
  (req, res) => {
    const from = req.headers['if-range'] === etag ? Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0) : 0
    if (from) res.writeHead(206, { 'content-range': `bytes ${from}-${body.length - 1}/${body.length}`, 'content-length': body.length - from, etag })
    else res.writeHead(200, { 'content-length': body.length, etag })
    res.end(body.subarray(from))
  }

const saved = { ...RETRY }
beforeEach(async () => {
  Object.assign(RETRY, { delaysMs: [1, 1, 1], stallMs: 300 })
  dir = mkdtempSync(join(tmpdir(), 'retry-'))
  steps = []
  ranges = []
  server = createServer((req, res) => {
    ranges.push(req.headers.range)
    ;(steps.shift() ?? fail(500))(req, res)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/port.zip`
})
afterEach(() => {
  Object.assign(RETRY, saved)
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true })
})

const download = (signal = new AbortController().signal) => downloadAsset(url, source, join(dir, 'f'), body.length, () => undefined, signal)
const result = () => readFileSync(join(dir, 'f'))

describe('downloadAsset', () => {
  it('gets through errors 500, a dropped and a silent connection, resuming', async () => {
    steps = [fail(500), partial(2000, 'drop'), fail(500), serve()]
    await download()
    expect(result().equals(body)).toBe(true)
    expect(ranges).toEqual([undefined, undefined, 'bytes=2000-', 'bytes=2000-'])
    ranges = []
    steps = [partial(0, 'hang'), partial(1000, 'hang'), serve()]
    await download()
    expect(result().equals(body)).toBe(true)
    expect(ranges).toEqual([undefined, undefined, 'bytes=1000-'])
  })

  it('starts over when the file was replaced meanwhile', async () => {
    steps = [partial(2000, 'drop', '"old"'), serve('"new"')]
    await download()
    expect(result().equals(body)).toBe(true)
  })

  it('gives up after a few failures in a row, saying whose problem it is', async () => {
    await expect(download()).rejects.toThrow(/git\.example\.org.*500/)
    expect(ranges).toHaveLength(4)
  })

  it('does not insist on a missing file', async () => {
    steps = [fail(404)]
    await expect(download()).rejects.toThrow(/404/)
    expect(ranges).toHaveLength(1)
  })

  it('stops at once when canceled, even between attempts', async () => {
    RETRY.delaysMs = [60_000]
    const abort = new AbortController()
    const p = download(abort.signal)
    setTimeout(() => abort.abort(), 50)
    await expect(p).rejects.toThrow(/cancel/i)
    expect(ranges).toHaveLength(1)
  })
})

describe('fetchSmallText', () => {
  it('tries again after a server error', async () => {
    steps = [fail(500), (_q, res) => res.end('sums')]
    expect(await fetchSmallText(url, source)).toBe('sums')
  })
})
