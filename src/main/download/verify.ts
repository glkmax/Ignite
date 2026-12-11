/**
 * Verificação dos arquivos do jogo contra o .torrent salvo: relê tudo do disco e confere o SHA-1 de cada
 * pedaço. Sem Electron e sem aria2 (o aria2 só entra para reparar o que estiver errado).
 */
import { createHash } from 'node:crypto'
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'

type BValue = number | Buffer | BValue[] | { [key: string]: BValue }

/** Bencode mínimo (o que um .torrent usa): inteiros, strings como Buffer, listas e dicionários. */
export function decodeBencode(buf: Buffer): BValue {
  let pos = 0
  const fail = (msg: string): never => {
    throw new Error(`bencode: ${msg} (byte ${pos})`)
  }
  const read = (): BValue => {
    const c = buf[pos]
    if (c === 0x69) {
      // i<num>e
      const end = buf.indexOf(0x65, pos)
      if (end < 0) fail('integer without end')
      const n = Number(buf.toString('latin1', pos + 1, end))
      if (!Number.isSafeInteger(n)) fail('invalid integer')
      pos = end + 1
      return n
    }
    if (c === 0x6c) {
      pos++
      const list: BValue[] = []
      while (buf[pos] !== 0x65) {
        if (pos >= buf.length) fail('list without end')
        list.push(read())
      }
      pos++
      return list
    }
    if (c === 0x64) {
      pos++
      const dict: { [key: string]: BValue } = {}
      while (buf[pos] !== 0x65) {
        if (pos >= buf.length) fail('dictionary without end')
        const key = read()
        if (!Buffer.isBuffer(key)) fail('dictionary key is not a string')
        dict[(key as Buffer).toString('utf8')] = read()
      }
      pos++
      return dict
    }
    if (c >= 0x30 && c <= 0x39) {
      const colon = buf.indexOf(0x3a, pos)
      if (colon < 0) fail('string without length')
      const len = Number(buf.toString('latin1', pos, colon))
      if (!Number.isSafeInteger(len) || colon + 1 + len > buf.length) fail('invalid string length')
      const s = buf.subarray(colon + 1, colon + 1 + len)
      pos = colon + 1 + len
      return s
    }
    return fail('unexpected byte')
  }
  return read()
}

export interface TorrentFile {
  /** caminho relativo à pasta de download, com as pastas do torrent (inclui o nome do torrent se tiver várias) */
  path: string
  length: number
  /** arquivo de enchimento (BEP 47): só zeros, nunca lido do disco */
  pad: boolean
}

export interface TorrentInfo {
  name: string
  /** pasta que o aria2 cria para o torrent (= name) quando ele tem vários arquivos; null = um arquivo só, solto */
  rootFolder: string | null
  pieceLength: number
  /** SHA-1 de cada pedaço, 20 bytes cada, na ordem */
  pieces: Buffer
  files: TorrentFile[]
  totalLength: number
}

/** Troca o que o Windows não aceita num nome de arquivo (como o aria2 faz, em vez de falhar). */
function cleanName(part: string): string {
  return part.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
}

function dict(v: BValue | undefined, what: string): { [key: string]: BValue } {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Buffer.isBuffer(v)) throw new Error(`torrent: ${what} missing`)
  return v
}

function str(v: BValue | undefined, what: string): string {
  if (!Buffer.isBuffer(v)) throw new Error(`torrent: ${what} missing`)
  return v.toString('utf8')
}

function int(v: BValue | undefined, what: string): number {
  if (typeof v !== 'number' || v < 0) throw new Error(`torrent: ${what} missing`)
  return v
}

/** Lê o que importa do .torrent (BitTorrent v1, como o aria2 baixa). */
export function parseTorrent(buf: Buffer): TorrentInfo {
  const info = dict(dict(decodeBencode(buf), 'root').info, 'info')
  const name = cleanName(str(info['name.utf-8'] ?? info.name, 'name'))
  const pieceLength = int(info['piece length'], 'piece length')
  if (pieceLength === 0) throw new Error('torrent: piece length is 0')
  const pieces = info.pieces
  if (!Buffer.isBuffer(pieces) || pieces.length % 20 !== 0) throw new Error('torrent: pieces missing')

  let files: TorrentFile[]
  if (Array.isArray(info.files)) {
    files = info.files.map((entry, i) => {
      const f = dict(entry, `files[${i}]`)
      const parts = f['path.utf-8'] ?? f.path
      if (!Array.isArray(parts) || parts.length === 0) throw new Error(`torrent: files[${i}].path missing`)
      const attr = Buffer.isBuffer(f.attr) ? f.attr.toString('latin1') : ''
      return {
        path: join(name, ...parts.map((p) => cleanName(str(p, `files[${i}].path`)))),
        length: int(f.length, `files[${i}].length`),
        pad: attr.includes('p')
      }
    })
  } else {
    files = [{ path: name, length: int(info.length, 'length'), pad: false }]
  }
  const totalLength = files.reduce((acc, f) => acc + f.length, 0)
  if (Math.ceil(totalLength / pieceLength) !== pieces.length / 20) throw new Error('torrent: piece count does not match the size')
  const rootFolder = Array.isArray(info.files) ? name : null
  return { name, rootFolder, pieceLength, pieces, files, totalLength }
}

/**
 * Procura em `dir` o .torrent que o aria2 salva ao baixar um magnet (<infoHash>.torrent) cuja pasta do torrent
 * existe ali dentro: sinal de que o jogo foi baixado nessa pasta e está em <dir>\<pasta>. null = não achou.
 */
export async function findSavedTorrent(dir: string): Promise<{ infoHash: string; rootFolder: string } | null> {
  const names = await readdir(dir).catch(() => [] as string[])
  for (const n of names) {
    const m = /^([0-9a-f]{40})\.torrent$/i.exec(n)
    if (!m) continue
    try {
      const t = parseTorrent(await readFile(join(dir, n)))
      if (t.rootFolder && (await stat(join(dir, t.rootFolder))).isDirectory()) return { infoHash: m[1], rootFolder: t.rootFolder }
    } catch {
      // .torrent ilegível ou pasta dele não existe: tenta o próximo
    }
  }
  return null
}

export type FileCheck = 'ok' | 'damaged' | 'missing' | 'skipped' | 'pad'

export interface VerifyOptions {
  /** true = o arquivo foi mexido pelos passos de instalação: não é lido nem entra no resultado */
  skip?: (absPath: string) => boolean
  signal?: AbortSignal
  /** bytes conferidos até agora (inclui os pulados), de `total` */
  onProgress?: (checked: number, total: number) => void
}

const CHUNK = 4 * 1024 * 1024
const ZEROS = Buffer.alloc(CHUNK)

/**
 * Confere cada pedaço do torrent com o que está em `dir`. Devolve o estado de cada arquivo, na ordem do torrent.
 *
 * Um pedaço pode cobrir o fim de um arquivo e o começo do próximo. Se ele falha e um dos arquivos nele falta,
 * está curto ou foi pulado, a culpa fica com esse (ao repará-lo, o pedaço inteiro é regravado); senão, todos os
 * arquivos do pedaço ficam como danificados.
 */
export async function verifyTorrent(t: TorrentInfo, dir: string, opts: VerifyOptions = {}): Promise<FileCheck[]> {
  const result: FileCheck[] = t.files.map((f) => (f.pad ? 'pad' : 'ok'))
  /** arquivo que não pôde ser lido inteiro (falta, curto ou pulado): leva a culpa dos pedaços dele */
  const unreadable = new Set<number>()
  const nPieces = t.pieces.length / 20
  let piece = 0
  let filled = 0
  let hash = createHash('sha1')
  let poisoned = false
  let inPiece = new Set<number>()
  let checked = 0
  let lastReport = 0

  const pieceSize = (i: number): number => (i < nPieces - 1 ? t.pieceLength : t.totalLength - t.pieceLength * (nPieces - 1))

  const finishPiece = (): void => {
    const ok = !poisoned && hash.digest().equals(t.pieces.subarray(piece * 20, piece * 20 + 20))
    if (!ok) {
      const blamed = [...inPiece].filter((i) => unreadable.has(i))
      for (const i of blamed.length > 0 ? blamed : [...inPiece]) {
        if (result[i] === 'ok') result[i] = 'damaged'
      }
    }
    piece++
    filled = 0
    hash = createHash('sha1')
    poisoned = false
    inPiece = new Set()
  }

  /** passa `len` bytes do arquivo `file` pelo pedaço atual; `data` null = bytes que não dá para ler */
  const feed = (file: number, data: Buffer | null, len: number): void => {
    let off = 0
    while (off < len) {
      const take = Math.min(len - off, pieceSize(piece) - filled)
      if (!t.files[file].pad) inPiece.add(file)
      if (data) hash.update(data.subarray(off, off + take))
      else poisoned = true
      off += take
      filled += take
      if (filled === pieceSize(piece)) finishPiece()
    }
    checked += len
    if (opts.onProgress && (checked - lastReport >= CHUNK * 4 || checked === t.totalLength)) {
      lastReport = checked
      opts.onProgress(checked, t.totalLength)
    }
  }

  const root = resolve(dir) + sep
  for (let i = 0; i < t.files.length; i++) {
    opts.signal?.throwIfAborted()
    const f = t.files[i]
    if (f.length === 0) continue
    if (f.pad) {
      for (let left = f.length; left > 0; left -= CHUNK) feed(i, ZEROS, Math.min(left, CHUNK))
      continue
    }
    const abs = resolve(dir, f.path)
    if (!abs.startsWith(root)) throw new Error(`torrent: path outside the game folder: ${f.path}`)
    if (opts.skip?.(abs)) {
      result[i] = 'skipped'
      unreadable.add(i)
      feed(i, null, f.length)
      continue
    }
    const size = await stat(abs).then((s) => (s.isFile() ? s.size : -1), () => -1)
    if (size < 0) {
      result[i] = 'missing'
      unreadable.add(i)
      feed(i, null, f.length)
      continue
    }
    const readable = Math.min(size, f.length)
    if (readable < f.length) {
      result[i] = 'damaged'
      unreadable.add(i)
    }
    const fh = await open(abs, 'r')
    try {
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, Math.max(readable, 1)))
      let pos = 0
      while (pos < readable) {
        opts.signal?.throwIfAborted()
        const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, readable - pos), pos)
        if (bytesRead === 0) break
        feed(i, buf, bytesRead)
        pos += bytesRead
      }
      if (pos < f.length) {
        if (!unreadable.has(i)) {
          result[i] = 'damaged'
          unreadable.add(i)
        }
        feed(i, null, f.length - pos)
      }
    } finally {
      await fh.close()
    }
  }
  return result
}
