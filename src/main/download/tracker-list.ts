/** Funções puras da lista de trackers públicos (sem Electron): leitura, validação e lista de reserva. */

/** Lista pública e atualizada com frequência (ngosang/trackerslist); a 2ª é o mesmo arquivo em outro servidor. */
export const TRACKER_SOURCES = [
  'https://cdn.jsdelivr.net/gh/ngosang/trackerslist@master/trackers_best.txt',
  'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_best.txt'
]

/** Se a internet ou as fontes falharem e não houver cache, estes ainda ajudam. */
export const FALLBACK_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.tracker.cl:1337/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'udp://open.stealth.si:80/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://explodie.org:6969/announce'
]

export const MAX_TRACKERS = 40
/** Quanto tempo a lista em cache vale antes de buscar de novo. */
export const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Uma URL por linha; só udp/http/https com host, sem repetidos, no máximo MAX_TRACKERS. */
export function parseTrackers(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!/^(udp|https?):\/\//i.test(line)) continue
    try {
      if (!new URL(line).hostname) continue
    } catch {
      continue
    }
    const key = line.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(line)
    if (out.length >= MAX_TRACKERS) break
  }
  return out
}

export interface TrackerCache {
  fetchedAt: number
  trackers: string[]
}

export function cacheIsFresh(cache: TrackerCache | null, now: number): boolean {
  return !!cache && cache.trackers.length > 0 && now - cache.fetchedAt < CACHE_MAX_AGE_MS
}
