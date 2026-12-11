import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decodeBencode, parseTorrent, verifyTorrent } from './verify'

type Ben = number | string | Buffer | Ben[] | { [k: string]: Ben }

function encode(v: Ben): Buffer {
  if (typeof v === 'number') return Buffer.from(`i${v}e`)
  if (typeof v === 'string') return encode(Buffer.from(v))
  if (Buffer.isBuffer(v)) return Buffer.concat([Buffer.from(`${v.length}:`), v])
  if (Array.isArray(v)) return Buffer.concat([Buffer.from('l'), ...v.map(encode), Buffer.from('e')])
  const keys = Object.keys(v).sort()
  return Buffer.concat([Buffer.from('d'), ...keys.flatMap((k) => [encode(k), encode(v[k])]), Buffer.from('e')])
}

interface Spec {
  path: string[]
  data: Buffer
  pad?: boolean
}

/** .torrent de várias pastas com pedaços de 16 bytes: os pedaços cruzam a divisa entre arquivos. */
function makeTorrent(name: string, files: Spec[], pieceLength = 16): Buffer {
  const all = Buffer.concat(files.map((f) => f.data))
  const hashes: Buffer[] = []
  for (let off = 0; off < all.length; off += pieceLength) {
    hashes.push(createHash('sha1').update(all.subarray(off, off + pieceLength)).digest())
  }
  return encode({
    announce: 'udp://example.invalid:1',
    info: {
      name,
      'piece length': pieceLength,
      pieces: Buffer.concat(hashes),
      files: files.map((f) => ({ length: f.data.length, path: f.path, ...(f.pad ? { attr: 'p' } : {}) }))
    }
  })
}

const bytes = (n: number, seed: number): Buffer => Buffer.from(Array.from({ length: n }, (_, i) => (i * 7 + seed) % 251))

let dir: string
const files: Spec[] = [
  { path: ['a.bin'], data: bytes(40, 1) },
  { path: ['sub', 'b.bin'], data: bytes(30, 2) },
  { path: ['.pad', '0'], data: Buffer.alloc(10), pad: true },
  { path: ['sub', 'c.bin'], data: bytes(25, 3) }
]

function writeAll(): void {
  for (const f of files) {
    if (f.pad) continue
    const p = join(dir, 'Jogo', ...f.path)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, f.data)
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'verify-'))
  writeAll()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const torrent = (): ReturnType<typeof parseTorrent> => parseTorrent(makeTorrent('Jogo', files))

describe('parseTorrent', () => {
  it('lê nome, pedaços e arquivos (com o de enchimento marcado)', () => {
    const t = torrent()
    expect(t.name).toBe('Jogo')
    expect(t.totalLength).toBe(105)
    expect(t.pieces.length).toBe(Math.ceil(105 / 16) * 20)
    expect(t.files.map((f) => f.path)).toEqual([join('Jogo', 'a.bin'), join('Jogo', 'sub', 'b.bin'), join('Jogo', '.pad', '0'), join('Jogo', 'sub', 'c.bin')])
    expect(t.files[2].pad).toBe(true)
    expect(t.rootFolder).toBe('Jogo')
  })
  it('torrent de um arquivo só', () => {
    const data = bytes(20, 9)
    const raw = encode({ info: { name: 'x.iso', length: 20, 'piece length': 16, pieces: Buffer.concat([0, 16].map((o) => createHash('sha1').update(data.subarray(o, o + 16)).digest())) } })
    expect(parseTorrent(raw).files).toEqual([{ path: 'x.iso', length: 20, pad: false }])
    expect(parseTorrent(raw).rootFolder).toBeNull()
  })
  it('recusa .torrent quebrado', () => {
    expect(() => decodeBencode(Buffer.from('d4:info'))).toThrow(/bencode/)
    expect(() => parseTorrent(encode({ info: { name: 'x', length: 5, 'piece length': 16, pieces: Buffer.alloc(40) } }))).toThrow(/piece count/)
  })
})

describe('verifyTorrent', () => {
  it('tudo igual ao torrent: tudo ok e progresso até o fim', async () => {
    const seen: number[] = []
    const r = await verifyTorrent(torrent(), dir, { onProgress: (c) => seen.push(c) })
    expect(r).toEqual(['ok', 'ok', 'pad', 'ok'])
    expect(seen.at(-1)).toBe(105)
  })
  it('um byte trocado acusa só o arquivo dele', async () => {
    const data = Buffer.from(files[3].data)
    data[20] ^= 0xff
    writeFileSync(join(dir, 'Jogo', 'sub', 'c.bin'), data)
    expect(await verifyTorrent(torrent(), dir)).toEqual(['ok', 'ok', 'pad', 'damaged'])
  })
  it('byte trocado num pedaço que cruza dois arquivos: os dois ficam danificados', async () => {
    // pedaço 2 = bytes 32..47: fim de a.bin (32..39) e começo de b.bin (40..47)
    const data = Buffer.from(files[0].data)
    data[35] ^= 0xff
    writeFileSync(join(dir, 'Jogo', 'a.bin'), data)
    expect(await verifyTorrent(torrent(), dir)).toEqual(['damaged', 'damaged', 'pad', 'ok'])
  })
  it('arquivo faltando leva a culpa do pedaço dividido; o vizinho fica ok', async () => {
    rmSync(join(dir, 'Jogo', 'sub', 'b.bin'))
    expect(await verifyTorrent(torrent(), dir)).toEqual(['ok', 'missing', 'pad', 'ok'])
  })
  it('arquivo curto fica danificado', async () => {
    truncateSync(join(dir, 'Jogo', 'a.bin'), 10)
    expect(await verifyTorrent(torrent(), dir)).toEqual(['damaged', 'ok', 'pad', 'ok'])
  })
  it('arquivo mudado pelos passos de instalação é pulado, sem acusar o vizinho', async () => {
    writeFileSync(join(dir, 'Jogo', 'sub', 'b.bin'), 'trocado pelo plano')
    const r = await verifyTorrent(torrent(), dir, { skip: (abs) => abs.endsWith('b.bin') })
    expect(r).toEqual(['ok', 'skipped', 'pad', 'ok'])
  })
  it('para quando o sinal é abortado', async () => {
    const abort = new AbortController()
    abort.abort()
    await expect(verifyTorrent(torrent(), dir, { signal: abort.signal })).rejects.toThrow()
  })
  it('recusa caminho do torrent que sai da pasta', async () => {
    const evil = parseTorrent(makeTorrent('Jogo', [{ path: ['..', '..', 'fora.bin'], data: bytes(16, 1) }]))
    await expect(verifyTorrent(evil, dir)).rejects.toThrow(/outside/)
  })
})
