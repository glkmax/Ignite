/**
 * Finds out which release a port on disk came from, by comparing its files with the published packages.
 * Zip packages are not downloaded: only the index at the end of the file (names, sizes, CRC-32) is read.
 * No Electron here: the network comes in as `readRange`.
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { crc32 } from 'node:zlib'
import { sha256File } from './checksum'
import { pickAsset, type ReleaseAsset, type ReleaseInfo } from './releases'

export interface ZipEntry {
  path: string
  size: number
  crc: number
}

/** Bytes [start, end) of the asset; null when the server doesn't serve parts of a file. */
export type ReadRange = (asset: ReleaseAsset, start: number, end: number) => Promise<Buffer | null>

const END_SIZE = 22
/** End record plus the longest comment; in practice it already holds the whole index of a port package. */
const TAIL = 64 * 1024 + END_SIZE
const MAX_INDEX = 16 * 1024 * 1024
const PARALLEL = 4
/** Share of the package's files that must be on disk, unchanged. The player may have swapped a DLL or two. */
const MIN_MATCH = 0.7

/** Entries of a zip, without the single top folder the installer also drops. null = not readable this way. */
export async function readZipIndex(asset: ReleaseAsset, readRange: ReadRange): Promise<ZipEntry[] | null> {
  if (asset.size < END_SIZE) return null
  const tailStart = Math.max(0, asset.size - TAIL)
  const tail = await readRange(asset, tailStart, asset.size)
  if (!tail) return null
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (end < 0 || end + END_SIZE > tail.length) return null
  const size = tail.readUInt32LE(end + 12)
  const start = tail.readUInt32LE(end + 16)
  // zip64 (over 4 GB) or a broken record
  if (start === 0xffffffff || size > MAX_INDEX || start + size > asset.size) return null
  const index = start >= tailStart ? tail.subarray(start - tailStart, start - tailStart + size) : await readRange(asset, start, start + size)
  if (!index) return null

  const entries: ZipEntry[] = []
  for (let p = 0; p + 46 <= index.length && index.readUInt32LE(p) === 0x02014b50; ) {
    const nameLen = index.readUInt16LE(p + 28)
    const path = index.toString('utf8', p + 46, p + 46 + nameLen).replaceAll('\\', '/')
    if (!path.endsWith('/')) entries.push({ path, size: index.readUInt32LE(p + 24), crc: index.readUInt32LE(p + 16) })
    p += 46 + nameLen + index.readUInt16LE(p + 30) + index.readUInt16LE(p + 32)
  }
  const top = entries[0]?.path.split('/')[0]
  const wrapped = entries.length > 0 && entries.every((e) => e.path.startsWith(`${top}/`))
  return wrapped ? entries.map((e) => ({ ...e, path: e.path.slice(top.length + 1) })) : entries
}

function crcOf(file: string): Promise<number> {
  return new Promise((done, reject) => {
    let crc = 0
    createReadStream(file)
      .on('data', (d) => (crc = crc32(d, crc)))
      .on('error', reject)
      .on('end', () => done(crc))
  })
}

/** The port's files, each one read at most once however many releases it is compared with. */
export class LocalFiles {
  private readonly sizes = new Map<string, Promise<number | null>>()
  private readonly crcs = new Map<string, Promise<number | null>>()

  constructor(private readonly dir: string) {}

  private once<T>(map: Map<string, Promise<T>>, path: string, read: (file: string) => Promise<T>, missing: T): Promise<T> {
    let v = map.get(path)
    if (!v) {
      const file = resolve(join(this.dir, path))
      // the names come from the package: never look outside the port's folder
      v = file.startsWith(resolve(this.dir) + sep) ? read(file).catch(() => missing) : Promise.resolve(missing)
      map.set(path, v)
    }
    return v
  }

  size(path: string): Promise<number | null> {
    return this.once<number | null>(this.sizes, path, async (f) => (await stat(f)).size, null)
  }

  crc(path: string): Promise<number | null> {
    return this.once<number | null>(this.crcs, path, crcOf, null)
  }

  sha256(path: string): Promise<string> {
    return sha256File(join(this.dir, path))
  }
}

async function matchShare(entries: ZipEntry[], local: Pick<LocalFiles, 'size' | 'crc'>): Promise<number> {
  let same = 0
  for (const e of entries) {
    if ((await local.size(e.path)) === e.size && (await local.crc(e.path)) === e.crc) same++
  }
  return entries.length ? same / entries.length : 0
}

/**
 * The release the files came from; null = none is clearly the one (modified port, or two releases just as close).
 * `preserve`: paths the player changes, left out of the comparison. Throws on a network failure.
 */
export async function identifyRelease(
  releases: ReleaseInfo[],
  assetPattern: string,
  preserve: string[],
  local: Pick<LocalFiles, 'size' | 'crc' | 'sha256'>,
  readRange: ReadRange
): Promise<ReleaseInfo | null> {
  const queue = releases.flatMap((r) => {
    const asset = pickAsset(r, assetPattern)
    return asset ? [{ r, asset }] : []
  })
  if (queue.length === 0) return null

  // the asset is the port itself (MiniXS.exe): same size, then same SHA-256 when it was published
  if (!/\.zip$/i.test(queue[0].asset.name)) {
    const same: typeof queue = []
    for (const x of queue) if (x.asset.size > 0 && (await local.size(x.asset.name)) === x.asset.size) same.push(x)
    if (same.length === 0) return null
    const sha = same.some((x) => x.asset.digest) ? await local.sha256(same[0].asset.name) : null
    const exact = same.find((x) => x.asset.digest && x.asset.digest === sha)
    if (exact) return exact.r
    const unsigned = same.filter((x) => !x.asset.digest)
    return unsigned.length === 1 ? unsigned[0].r : null
  }

  const kept = preserve.map((p) => p.toLowerCase())
  const scores: { r: ReleaseInfo; share: number }[] = []
  let exact = false
  const worker = async (): Promise<void> => {
    for (let x = queue.shift(); x && !exact; x = queue.shift()) {
      const index = /\.zip$/i.test(x.asset.name) ? await readZipIndex(x.asset, readRange) : null
      const entries = (index ?? []).filter((e) => {
        const low = e.path.toLowerCase()
        return !kept.some((p) => low === p || low.startsWith(`${p}/`))
      })
      const share = await matchShare(entries, local)
      scores.push({ r: x.r, share })
      if (share === 1) exact = true
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker))
  scores.sort((a, b) => b.share - a.share)
  const [best, next] = scores
  return best && best.share >= MIN_MATCH && best.share > (next?.share ?? 0) ? best.r : null
}
