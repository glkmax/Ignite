/** Identifying the release of a port on disk by its files. */
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { crc32 } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { identifyRelease, LocalFiles, readZipIndex, type ReadRange } from './identify'
import type { ReleaseInfo } from './releases'

type Files = Record<string, string>
let dir: string
const packages = new Map<string, Buffer>()
let bytesRead = 0

/** Minimal stored (uncompressed) zip. */
function zip(files: Files, comment = ''): Buffer {
  const bodies: Buffer[] = []
  const index: Buffer[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name)
    const data = Buffer.from(text)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt32LE(crc32(data), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt32LE(crc32(data), 16)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(n.length, 28)
    entry.writeUInt32LE(offset, 42)
    bodies.push(local, n, data)
    index.push(entry, n)
    offset += 30 + n.length + data.length
  }
  const cd = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(comment.length, 20)
  return Buffer.concat([...bodies, cd, end, Buffer.from(comment)])
}

const readRange: ReadRange = async (asset, start, end) => {
  bytesRead += end - start
  return packages.get(asset.url)!.subarray(start, end)
}

function release(tag: string, assetName: string, bytes: Buffer, digest = false): ReleaseInfo {
  packages.set(tag, bytes)
  const asset = { name: assetName, url: tag, size: bytes.length, ...(digest ? { digest: createHash('sha256').update(bytes).digest('hex') } : {}) }
  return { tag, name: tag, publishedAt: `2026-01-0${tag.slice(1)}T00:00:00Z`, prerelease: false, assets: [asset], notes: '', url: null }
}

function install(files: Files): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
}

const version = (n: number): Files => ({ 'port.exe': `launcher ${n}`, 'bin/game.exe': `game ${n}`, 'bin/a.dll': 'a', 'bin/b.dll': 'b', 'launcher.ini': 'default' })
const wrapped = (n: number): Files => Object.fromEntries(Object.entries(version(n)).map(([k, v]) => [`Port-${n}/${k}`, v]))
const zips = (): ReleaseInfo[] => [3, 2, 1].map((n) => release(`v${n}`, `Port-${n}.zip`, zip(n === 2 ? wrapped(n) : version(n), n === 1 ? 'a comment' : '')))
const identify = (releases: ReleaseInfo[], pattern = 'Port-*.zip') => identifyRelease(releases, pattern, ['launcher.ini'], new LocalFiles(dir), readRange).then((r) => r?.tag ?? null)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'identify-'))
  packages.clear()
  bytesRead = 0
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('identifyRelease', () => {
  it.each([1, 2, 3])('zip package: v%i, with settings changed by the player', async (n) => {
    install({ ...version(n), 'launcher.ini': 'mine', 'data/save.bin': 'x' })
    expect(await identify(zips())).toBe(`v${n}`)
  })

  it('still finds it with one library swapped, but not a heavily changed port', async () => {
    install({ ...version(2), 'bin/a.dll': 'other' })
    expect(await identify(zips())).toBe('v2')
    install({ 'port.exe': 'mod', 'bin/game.exe': 'mod' })
    expect(await identify(zips())).toBeNull()
  })

  it('does not guess between two identical packages', async () => {
    install({ ...version(1), 'bin/a.dll': 'other' })
    expect(await identify([release('v1', 'Port-1.zip', zip(version(1))), release('v2', 'Port-2.zip', zip(version(1)))])).toBeNull()
  })

  it('single executable: by SHA-256, or by a size only one release has', async () => {
    install({ 'port.exe': 'build-b' })
    const [a, b, c] = ['build-a', 'build-b', 'build-long'].map((s) => Buffer.from(s))
    expect(await identify([release('v1', 'port.exe', a, true), release('v2', 'port.exe', b, true)], 'port.exe')).toBe('v2')
    expect(await identify([release('v2', 'port.exe', b), release('v3', 'port.exe', c)], 'port.exe')).toBe('v2')
    expect(await identify([release('v1', 'port.exe', a), release('v2', 'port.exe', b)], 'port.exe')).toBeNull()
    expect(await identify([release('v1', 'port.exe', a, true)], 'port.exe')).toBeNull()
  })

  it('reads only the end of a big package, and never outside the port folder', async () => {
    const big = zip({ '../../evil.txt': 'x', 'port.exe': 'y'.repeat(400_000) })
    const r = release('v1', 'Port-1.zip', big)
    expect((await readZipIndex(r.assets[0], readRange))!.map((e) => e.path)).toEqual(['../../evil.txt', 'port.exe'])
    expect(bytesRead).toBeLessThan(70_000)
    expect(await new LocalFiles(dir).size('../../evil.txt')).toBeNull()
  })

  it('gives up without an error when the server does not serve ranges', async () => {
    install(version(1))
    expect(await identifyRelease(zips(), 'Port-*.zip', [], new LocalFiles(dir), async () => null)).toBeNull()
  })
})
