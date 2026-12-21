/**
 * Saves dos ports. Cada port declara a pasta de saves no providers.json ("saves": "{port}/data/...").
 * Cópias guardadas ficam fora da pasta do port (<dados do launcher>/saves/<id>/<quando>_<versão>), então
 * sobrevivem a remover, atualizar e voltar versão. Trazer saves (de outro port ou de uma cópia) sempre
 * guarda antes uma cópia do que vai ser substituído. Sem Electron aqui (testável no Vitest).
 */
import { existsSync } from 'node:fs'
import { cp, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SaveCopy, SavePoint, SaveReason, SaveSummary } from '../../shared/ipc'
import { t } from '../../shared/i18n'

/** Cópias automáticas guardadas por port (as feitas pelo jogador não têm limite). */
export const KEEP_AUTO = 10

const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}\/[0-9A-Za-z._-]{1,120}$/

interface Meta {
  portId: string
  portName: string
  tag: string | null
  createdAt: number
  reason: SaveReason
  note: string
}

export function isInside(child: string, parent: string): boolean {
  return resolve(child).toLowerCase().startsWith(resolve(parent).toLowerCase() + sep)
}

/**
 * Save slot header (file "1" in SARC…/vN): u64 at 0x10 = when the game saved (Unix seconds); at 0x24, the
 * mission name as zero-terminated UTF-16. Autosaves come as "(Salvamento automático) Name" (the text in
 * parentheses follows the game language). null = does not look like a header.
 */
export function parseSaveHeader(buf: Buffer, now = Date.now()): SavePoint | null {
  if (buf.length < 0x28) return null
  const raw = buf.subarray(0x24, Math.min(buf.length, 0x24 + 256) & ~1).toString('utf16le')
  const end = raw.indexOf('\0')
  const text = (end < 0 ? raw : raw.slice(0, end)).trim()
  if (!text || /[\u0000-\u001f\ufffd]/.test(text)) return null
  const m = /^\((.+?)\)\s*(.+)$/.exec(text)
  const secs = buf.readUInt32LE(0x10) + buf.readUInt32LE(0x14) * 2 ** 32
  // from 2000 to tomorrow: anything else is not a date (header of another format)
  const savedAt = secs >= 946_684_800 && secs * 1000 <= now + 86_400_000 ? secs * 1000 : null
  return { title: m ? m[2].trim() : text, auto: Boolean(m), savedAt, progress: null }
}

/** Bytes of the save data file ("0") that hold its own header, up to the completion figure. */
export const SAVE_DATA_HEAD = 0x15c

/**
 * Game completion in the save data file ("0" next to the header "1"): it starts with "ASAV" and keeps, at
 * 0x158, a float32 with the completion percentage (16.83 → 17.82 → 19.80 → 48.51 along the story; the same
 * mission always gives the same figure). null = another format or a value that is not a percentage.
 */
export function parseSaveProgress(buf: Buffer): number | null {
  if (buf.length < SAVE_DATA_HEAD || buf.toString('latin1', 0, 4) !== 'ASAV') return null
  const v = buf.readFloatLE(0x158)
  return Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 100) / 100 : null
}

/** Only the head of the data file: it is hundreds of KB and the figure sits near the start. */
async function readSaveProgress(file: string): Promise<number | null> {
  const fh = await open(file, 'r').catch(() => null)
  if (!fh) return null
  try {
    const buf = Buffer.alloc(SAVE_DATA_HEAD)
    const { bytesRead } = await fh.read(buf, 0, SAVE_DATA_HEAD, 0)
    return parseSaveProgress(buf.subarray(0, bytesRead))
  } catch {
    return null
  } finally {
    await fh.close()
  }
}

/** Save slot: a SARC… folder (the name may have "~hash" after it) with versions v1, v2…; "1" is the header. */
const SLOT_RE = /^SARC\d*(~|$)/i
const VERSION_RE = /^v(\d+)$/

/** Files, size, last change and the most recent save point of a folder; null if missing or empty. */
export async function summarize(dir: string): Promise<SaveSummary | null> {
  let files = 0
  let size = 0
  let modifiedAt = 0
  // per slot, the header of the highest version (the one the game loads)
  const slots = new Map<string, { version: number; header: string; mtime: number }>()
  const walk = async (d: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = join(d, e.name)
      if (e.isDirectory()) await walk(p)
      else if (e.isFile()) {
        const s = await stat(p).catch(() => null)
        if (!s) continue
        files++
        size += s.size
        modifiedAt = Math.max(modifiedAt, s.mtimeMs)
        const v = VERSION_RE.exec(basename(d))
        const slot = dirname(d)
        if (e.name === '1' && v && SLOT_RE.test(basename(slot))) {
          const version = Number(v[1])
          const had = slots.get(slot)
          if (!had || version > had.version) slots.set(slot, { version, header: p, mtime: s.mtimeMs })
        }
      }
    }
  }
  await walk(dir)
  if (files === 0) return null
  let point: SavePoint | null = null
  let pointAt = -1
  for (const s of slots.values()) {
    const buf = await readFile(s.header).catch(() => null)
    const p = buf ? parseSaveHeader(buf) : null
    const at = p?.savedAt ?? s.mtime
    if (p && at > pointAt) {
      point = { ...p, progress: await readSaveProgress(join(dirname(s.header), '0')) }
      pointAt = at
    }
  }
  return { files, size, modifiedAt: modifiedAt || null, point }
}

/**
 * Troca o conteúdo de `dest` pelo de `src`: copia para uma pasta ao lado e só então troca, para um erro
 * no meio não deixar os saves pela metade.
 */
export async function replaceDir(src: string, dest: string): Promise<void> {
  const staging = `${dest}.launcher-novo`
  const old = `${dest}.launcher-velho`
  await rm(staging, { recursive: true, force: true })
  await rm(old, { recursive: true, force: true })
  await cp(src, staging, { recursive: true })
  const had = existsSync(dest)
  if (had) await rename(dest, old)
  try {
    await rename(staging, dest)
  } catch (err) {
    if (had) await rename(old, dest).catch(() => undefined)
    throw err
  }
  await rm(old, { recursive: true, force: true })
}

function stamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[:.]/g, '-').replace('Z', '')
}

export class SaveStore {
  constructor(private readonly root: string) {}

  private dirOf(key: string): string {
    if (!KEY_RE.test(key)) throw new Error(t().portsMain.invalidCopy)
    const d = join(this.root, ...key.split('/'))
    if (!isInside(d, this.root)) throw new Error(t().portsMain.invalidCopy)
    return d
  }

  /** Pasta com os arquivos de uma cópia (para trazer de volta). */
  filesOf(key: string): string {
    const d = join(this.dirOf(key), 'saves')
    if (!existsSync(d)) throw new Error(t().portsMain.copyGone)
    return d
  }

  get folder(): string {
    return this.root
  }

  /**
   * Guarda o conteúdo de `src` (em <cópia>/saves) e das pastas `withDirs` ao lado dela (em <cópia>/<nome>,
   * ao lado de saves, como no port). Devolve null se não há saves (pasta vazia ou inexistente).
   */
  async create(src: string, meta: Omit<Meta, 'createdAt'>, now = Date.now(), withDirs: string[] = []): Promise<SaveCopy | null> {
    const summary = await summarize(src)
    if (!summary) return null
    const name = `${stamp(now)}_${(meta.tag ?? 'sem-versao').replace(/[^0-9A-Za-z._-]/g, '-')}`.slice(0, 120)
    const key = `${meta.portId}/${name}`
    const dir = this.dirOf(key)
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    await cp(src, join(dir, 'saves'), { recursive: true })
    for (const name of withDirs) {
      const from = join(dirname(src), name)
      if (existsSync(from)) await cp(from, join(dir, name), { recursive: true })
    }
    const full: Meta = { ...meta, createdAt: now }
    await writeFile(join(dir, 'copia.json'), JSON.stringify(full, null, 2))
    if (meta.reason !== 'manual') await this.prune(meta.portId)
    return { key, ...full, ...summary }
  }

  /** Todas as cópias, mais nova primeiro. */
  async list(): Promise<SaveCopy[]> {
    const out: SaveCopy[] = []
    const ports = await readdir(this.root, { withFileTypes: true }).catch(() => [])
    for (const p of ports) {
      if (!p.isDirectory()) continue
      const copies = await readdir(join(this.root, p.name), { withFileTypes: true }).catch(() => [])
      for (const c of copies) {
        const key = `${p.name}/${c.name}`
        if (!c.isDirectory() || !KEY_RE.test(key)) continue
        const dir = join(this.root, p.name, c.name)
        try {
          const meta = JSON.parse(await readFile(join(dir, 'copia.json'), 'utf8')) as Meta
          const summary = (await summarize(join(dir, 'saves'))) ?? { files: 0, size: 0, modifiedAt: null, point: null }
          out.push({ key, ...meta, ...summary })
        } catch {
          // cópia sem descrição (pasta mexida por fora): ignora
        }
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt)
  }

  async remove(key: string): Promise<void> {
    await rm(this.dirOf(key), { recursive: true, force: true })
  }

  /** Mantém só as KEEP_AUTO cópias automáticas mais novas deste port. */
  private async prune(portId: string): Promise<void> {
    const auto = (await this.list()).filter((c) => c.portId === portId && c.reason !== 'manual')
    for (const c of auto.slice(KEEP_AUTO)) await this.remove(c.key)
  }
}

/** Caminho da pasta de saves para mostrar: relativo à pasta do port. */
/** Caminho para mostrar: relativo à pasta do port, ou com %APPDATA% / %LOCALAPPDATA% no lugar do começo. */
export function displayPath(savesDir: string, portDir: string, roots: Record<string, string> = {}): string {
  const rel = relative(portDir, savesDir)
  if (!rel.startsWith('..') && !isAbsolute(rel)) return rel || '.'
  for (const [name, root] of Object.entries(roots)) {
    const r = relative(root, savesDir)
    if (r && !r.startsWith('..') && !isAbsolute(r)) return `%${name}%\\${r}`
  }
  return savesDir
}
