import type { SaveSource, SaveSummary, SavesOverview } from '../../../shared/ipc'

/** Two saves closer than this are the same save (a copy keeps the game's date, files may differ by seconds). */
export const SAME_SAVE_MS = 60_000

/** When the save was made: the date in the game header; without it, the files' last change. */
export function saveTime(s: SaveSummary): number | null {
  return s.point?.savedAt ?? s.modifiedAt
}

/** Importing `from` over `current` goes back in time. */
export function isOlder(from: SaveSummary, current: SaveSummary | null): boolean {
  const a = saveTime(from)
  const b = current ? saveTime(current) : null
  return a !== null && b !== null && a < b - SAME_SAVE_MS
}

/**
 * Another installed port whose current saves are newer than this port's (or this port has none yet):
 * the most recent one, so entering a port can offer to continue from where the player last saved.
 * null = this port is already the most recent, or nothing to compare.
 */
export function newerSaveSource(ov: SavesOverview): SaveSource | null {
  const here = ov.current ? saveTime(ov.current) : null
  let best: SaveSource | null = null
  let bestAt = -Infinity
  for (const o of ov.others) {
    const at = saveTime(o)
    if (at === null || at <= bestAt) continue
    best = o
    bestAt = at
  }
  if (!best) return null
  return here === null || bestAt > here + SAME_SAVE_MS ? best : null
}

/**
 * Identity of an offer: that save of that port over this port's current save. Turning it down (or bringing
 * it) settles that pair; a newer save elsewhere, or different saves here, ask again.
 */
export function offerKey(portId: string, src: SaveSource, current: SaveSummary | null): string {
  return `${portId}|${src.portId}|${saveTime(src) ?? 0}|${current ? (saveTime(current) ?? 0) : 'none'}`
}
