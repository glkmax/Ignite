import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { cacheIsFresh, FALLBACK_TRACKERS, parseTrackers, TRACKER_SOURCES, type TrackerCache } from './tracker-list'

const FETCH_TIMEOUT_MS = 5000

const cacheFile = (): string => join(app.getPath('userData'), 'trackers.json')

async function readCache(): Promise<TrackerCache | null> {
  try {
    const c = JSON.parse(await readFile(cacheFile(), 'utf8')) as TrackerCache
    if (typeof c.fetchedAt !== 'number' || !Array.isArray(c.trackers)) return null
    return { fetchedAt: c.fetchedAt, trackers: parseTrackers(c.trackers.join('\n')) }
  } catch {
    return null
  }
}

async function fetchList(): Promise<string[]> {
  for (const url of TRACKER_SOURCES) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      if (!res.ok) continue
      const list = parseTrackers(await res.text())
      if (list.length > 0) return list
    } catch {
      // fonte fora do ar ou sem internet: tenta a próxima
    }
  }
  return []
}

let inflight: Promise<string[]> | null = null

/**
 * Trackers públicos para magnets sem tracker (só DHT, que demora minutos). Cache de 24 h em userData;
 * sem rede usa o cache antigo e, sem cache, a lista de reserva. Nunca falha nem demora mais que ~10 s.
 */
export function resolveTrackers(): Promise<string[]> {
  inflight ??= (async () => {
    const cache = await readCache()
    if (cacheIsFresh(cache, Date.now())) return cache!.trackers
    const fresh = await fetchList()
    if (fresh.length > 0) {
      await writeFile(cacheFile(), JSON.stringify({ fetchedAt: Date.now(), trackers: fresh } satisfies TrackerCache)).catch(() => undefined)
      return fresh
    }
    return cache?.trackers.length ? cache.trackers : FALLBACK_TRACKERS
  })().finally(() => {
    inflight = null
  })
  return inflight
}
