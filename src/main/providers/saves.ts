/**
 * Saves dos ports. Cada port declara a pasta de saves no providers.json ("saves": "{port}/data/...").
 * Cópias guardadas ficam fora da pasta do port (<dados do launcher>/saves/<id>/<quando>_<versão>), então
 * sobrevivem a remover, atualizar e voltar versão. Trazer saves (de outro port ou de uma cópia) sempre
 * guarda antes uma cópia do que vai ser substituído. Sem Electron aqui (testável no Vitest).
 */
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { SaveCopy, SaveReason, SaveSummary } from '../../shared/ipc'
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

/** Arquivos, tamanho e última alteração de uma pasta; null se não existe ou está vazia. */
export async function summarize(dir: string): Promise<SaveSummary | null> {
  let files = 0
  let size = 0
  let modifiedAt = 0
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
      }
    }
  }
  await walk(dir)
  return files > 0 ? { files, size, modifiedAt: modifiedAt || null } : null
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
          const summary = (await summarize(join(dir, 'saves'))) ?? { files: 0, size: 0, modifiedAt: null }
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
