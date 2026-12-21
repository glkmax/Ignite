/**
 * Finds ports already on disk inside a ports folder, whatever put them there. Works for every provider in
 * providers.json: nothing here knows a specific port.
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { matchAsset, type ProviderConfig } from './config'
import type { GpuVendor } from './gpu'

/** Upper bound of folders looked at per level: the chosen folder may be something like Downloads. */
const MAX_FOLDERS = 200
const EXECUTABLE = /\.(exe|cmd|bat)$/i

function subfolders(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .slice(0, MAX_FOLDERS)
  } catch {
    return []
  }
}

/** Files the port runs, relative to its folder. */
function runFiles(actions: { run: string }[]): string[] {
  return actions.filter((a) => /^\{port\}[\\/]/.test(a.run)).map((a) => a.run.slice('{port}'.length + 1))
}

/** The folder itself or, when the package was extracted with an extra level, the subfolder that has the port. */
function locate(root: string, rel: string, has: (dir: string) => boolean): string | null {
  if (has(join(root, rel))) return rel
  const inner = subfolders(join(root, rel)).find((s) => has(join(root, rel, s)))
  return inner ? `${rel}/${inner}` : null
}

/** Any executable up to two levels down (a port version whose files have other names). */
function hasExecutable(dir: string, depth = 2): boolean {
  try {
    if (readdirSync(dir, { withFileTypes: true }).some((e) => e.isFile() && EXECUTABLE.test(e.name))) return true
  } catch {
    return false
  }
  return depth > 0 && subfolders(dir).some((s) => hasExecutable(join(dir, s), depth - 1))
}

/** Does the folder name look like the port's package ("Clancy-1.7.0" for "Clancy-*.zip")? */
function namedLikePackage(c: ProviderConfig, folder: string): boolean {
  return [c.asset, c.updateAsset].some((p) => {
    const ext = p ? /\.[a-z0-9]+$/i.exec(p)?.[0] : null
    return !!p && !!ext && matchAsset(p, folder + ext)
  })
}

/**
 * Port id → its folder, relative to `root` with "/". A folder named after the port's id belongs to that port;
 * any other folder must have everything the port's play buttons run. When several ports fit (Larp NVIDIA and
 * AMD run the same files), the package name and then this PC's GPU decide; still tied, it is left out.
 */
export function detectPorts(root: string, configs: ProviderConfig[], gpu: GpuVendor | null): Record<string, string> {
  const found: Record<string, string> = {}
  const folders = subfolders(root)
  const byId = new Map(folders.map((f) => [f.toLowerCase(), f]))
  for (const c of configs) {
    const folder = byId.get(c.id.toLowerCase())
    if (!folder) continue
    const files = runFiles([...c.play, ...c.setup])
    const at = locate(root, folder, (dir) => files.some((f) => existsSync(join(dir, f)))) ?? (hasExecutable(join(root, folder)) ? folder : null)
    if (at) found[c.id] = at
  }

  const ids = new Set(configs.map((c) => c.id.toLowerCase()))
  // newest first by name, so the latest of "Clancy-1.6.2" and "Clancy-1.10.0" wins
  const others = folders.filter((f) => !ids.has(f.toLowerCase())).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
  const candidates = configs.map((c) => ({ c, files: runFiles(c.play) })).filter((x) => x.files.length > 0)
  const complete = (files: string[], dir: string): boolean => files.every((f) => existsSync(join(dir, f)))
  // a folder that is the inside of another port ("LarpNeo" has the same files as a plain Larp) is not a port
  const insideAnother = (at: string): boolean => candidates.some((x) => complete(x.files, dirname(join(root, at))))
  for (const folder of others) {
    let fits = candidates.flatMap(({ c, files }) => {
      const at = locate(root, folder, (dir) => complete(files, dir))
      return at && !insideAnother(at) ? [{ c, at }] : []
    })
    const narrow = (test: (c: ProviderConfig, at: string) => boolean): void => {
      const kept = fits.filter((x) => test(x.c, x.at))
      if (fits.length > 1 && kept.length > 0) fits = kept
    }
    narrow((c, at) => at.split('/').some((name) => namedLikePackage(c, name)))
    if (gpu) narrow((c) => !c.gpu || c.gpu === gpu)
    if (fits.length === 1 && !found[fits[0].c.id]) found[fits[0].c.id] = fits[0].at
  }
  return found
}
