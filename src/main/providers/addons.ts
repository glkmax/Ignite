/**
 * Forces the game's add-ons (Ultimate Edition and Vice City Pack) on, whatever the port.
 *
 * The title asks the Xbox store which add-ons are owned; the ports answer from a list of Store IDs, read
 * from LARP_OWNED (the Larp family: Larp, VODKA, Tequila, MiniXS...) or CLANCY_OWNED (Clancy). Both take
 * the IDs comma-separated. This only unlocks content already in the game files.
 *
 * Some ports do not pass the variable on, so their own switch is turned on too, in the file it lives in:
 *   launcher-config.json  launch.ultimateEdition / launch.viceCityPack (VODKA, Tequila and their forks)
 *   launcher.ini          store_ultimate / store_vice_city (Clancy, whose launcher drops CLANCY_* it inherits)
 *   lmb.toml              [addons] ultimate_edition / addon_content_pack (Larp More Better reads no variable),
 *                         also in settings-backup/last-good.toml, the copy its --play restores
 * Only files the port already has are touched, and only those keys.
 */
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs'
import { basename, join } from 'node:path'
import { setIniKeys, setSectionText, setTextFile } from './ini'

/** Store IDs, as the ports' own launchers name them. */
export const ULTIMATE_EDITION_ID = '9PN4LLBR8RCH'
export const VICE_CITY_PACK_ID = '9PLVSSH8849X'
export const ADDON_IDS = [ULTIMATE_EDITION_ID, VICE_CITY_PACK_ID] as const

/** A comma-separated ID list with `add` joined in, each ID once (case ignored), the order kept. */
export function mergeOwned(current: string | undefined, add: readonly string[] = ADDON_IDS): string {
  const ids: string[] = []
  for (const id of [...(current ?? '').split(/[,;\s]+/), ...add].map((x) => x.trim())) {
    if (id && !ids.some((x) => x.toUpperCase() === id.toUpperCase())) ids.push(id)
  }
  return ids.join(',')
}

/** The variables that give every port both add-ons, keeping the IDs `base` already asks for. */
export function addonEnv(base: Record<string, string | undefined>): Record<string, string> {
  return { LARP_OWNED: mergeOwned(base.LARP_OWNED), CLANCY_OWNED: mergeOwned(base.CLANCY_OWNED) }
}

/** The files of a port that hold its own add-on switches, and what goes in each. */
interface AddonFile {
  file: string
  apply(): Promise<void>
}

function addonFiles(portDir: string, clancy: boolean): AddonFile[] {
  const files: AddonFile[] = []
  const json = join(portDir, 'launcher-config.json')
  if (existsSync(json) && hasLaunchObject(json)) {
    files.push({ file: json, apply: () => setIniKeys(json, { 'launch.ultimateEdition': true, 'launch.viceCityPack': true }, 'json') })
  }
  const ini = join(portDir, 'launcher.ini')
  if (clancy || (existsSync(ini) && /^\s*store_ultimate\s*=/m.test(readFileSync(ini, 'utf8')))) {
    files.push({ file: ini, apply: () => setIniKeys(ini, { store_ultimate: 'on', store_vice_city: 'on' }) })
  }
  // Larp More Better's --play puts its last good copy back over an lmb.toml changed outside its launcher,
  // so that copy gets the same two keys (lmb.toml first: no last good copy is touched without it)
  const toml = join(portDir, 'lmb.toml')
  if (existsSync(toml)) {
    for (const file of [toml, join(portDir, 'settings-backup', 'last-good.toml')].filter((f) => existsSync(f))) {
      files.push({
        file,
        apply: () => setTextFile(file, setSectionText(readFileSync(file, 'utf8'), 'addons', LMB_ADDONS, LMB_AFTER_ADDONS))
      })
    }
  }
  return files
}

/** Larp More Better 0.9 names the Vice City Pack addon_content_pack (0.8 wrote vice_city_pack, which 0.9 drops with the whole section). */
const LMB_ADDONS = { ultimate_edition: 'true', addon_content_pack: 'true' }
/**
 * Where Larp More Better writes [addons]: before [ui], and always before [raw_block], the game's own settings
 * it keeps last in the file (a section put after it does not survive the launcher's next save).
 */
const LMB_AFTER_ADDONS = ['ui', 'raw_block']

/** VODKA and Tequila keep their launch choices under "launch"; another port's launcher-config.json is left alone. */
function hasLaunchObject(file: string): boolean {
  try {
    const root = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown> | null
    const launch = root?.launch
    return typeof launch === 'object' && launch !== null && !Array.isArray(launch)
  } catch {
    return false // a broken file is the port's to fix, not ours to overwrite
  }
}

/**
 * Turns both add-ons on in the port's own settings. A file that cannot be written does not stop the game:
 * its error comes back for the log and the variables still go.
 */
export async function forceAddonsInPort(portDir: string, clancy: boolean): Promise<{ files: string[]; errors: string[] }> {
  const files: string[] = []
  const errors: string[] = []
  for (const f of addonFiles(portDir, clancy)) {
    try {
      await f.apply()
      files.push(f.file)
    } catch (err) {
      errors.push(`${f.file}: ${(err as Error).message}`)
    }
  }
  return { files, errors }
}

/**
 * Keeps both add-ons on while the port starts: some port launchers save their settings again when they open
 * (Larp More Better's window drops [addons] from lmb.toml), and the game only reads the file afterwards, when
 * Play is pressed there. Each time the port's folder changes, the switches go back in; a file already right is
 * not written, so the Ignite's own writes end the loop. Returns the function that stops watching; it also
 * stops by itself after `ms`.
 */
export function keepAddonsOn(
  portDir: string,
  clancy: boolean,
  ms: number,
  onReapplied: (files: string[], errors: string[]) => void
): () => void {
  let timer: NodeJS.Timeout | null = null
  let busy = false
  let again = false
  let stopped = false
  const snapshot = (): Map<string, string> => {
    const m = new Map<string, string>()
    for (const f of addonFiles(portDir, clancy)) {
      try {
        m.set(f.file, readFileSync(f.file, 'utf8'))
      } catch {
        m.set(f.file, '')
      }
    }
    return m
  }
  const reapply = async (): Promise<void> => {
    if (busy) {
      again = true
      return
    }
    busy = true
    try {
      do {
        again = false
        const before = snapshot()
        const r = await forceAddonsInPort(portDir, clancy)
        const changed = r.files.filter((f) => {
          try {
            return readFileSync(f, 'utf8') !== before.get(f)
          } catch {
            return false
          }
        })
        if (changed.length || r.errors.length) onReapplied(changed, r.errors)
      } while (again && !stopped)
    } finally {
      busy = false
    }
  }
  const names = new Set(['lmb.toml', 'launcher.ini', 'launcher-config.json'])
  let watcher: FSWatcher | null = null
  try {
    watcher = watch(portDir, (_event, name) => {
      if (stopped || !name || !names.has(basename(name.toString()).toLowerCase())) return
      if (timer) clearTimeout(timer)
      // the port writes through a temp file and a rename: act once it has settled
      timer = setTimeout(() => void reapply(), 100)
    })
    watcher.on('error', () => stop())
  } catch {
    // nothing to watch: the switches written before Play are all there is
  }
  const stop = (): void => {
    if (stopped) return
    stopped = true
    if (timer) clearTimeout(timer)
    clearTimeout(deadline)
    watcher?.close()
  }
  const deadline = setTimeout(stop, ms)
  deadline.unref()
  return stop
}
