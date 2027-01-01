import type { GameServer, MultiplayerId, ServerAccess } from '../../shared/ipc'

/**
 * The multiplayer mods whose public servers the Servers screen lists, and how to read each list.
 * Every list is the one the mod's own website shows; all of them are public and need no key.
 */
export interface Multiplayer {
  id: MultiplayerId
  name: string
  site: string
  download: string
  /** JSON list of public servers */
  directory: string
  /** link its program registers in Windows; null = it has none, so only the program itself can be opened */
  protocol: string | null
  parse(raw: unknown): ListedServer[]
}

/** `link` opens the mod's program on the server; it stays in the main process. */
export interface ListedServer {
  server: GameServer
  link: string | null
}

/** The biggest list has a few hundred KB; anything much bigger is not one. */
const MAX_BYTES = 4_000_000
const MAX_SERVERS = 1000

const AMERICASM_ID = /^cta:[0-9a-f]{32}$/
const HEX64 = /^[0-9a-f]{64}$/
/** host:port, with a name, an IPv4 or an IPv6 in brackets */
const ADDRESS = /^([A-Za-z0-9](?:[A-Za-z0-9.-]{0,252})|\[[0-9A-Fa-f:.]{2,45}\]):(\d{1,5})$/

/** The address when it is a plain host:port; null = nothing is opened with it. */
export function cleanAddress(raw: unknown): string | null {
  const m = typeof raw === 'string' ? ADDRESS.exec(raw) : null
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 65535 ? m[0] : null
}

/**
 * Text written by whoever runs the server: one line, without control, invisible or text-direction
 * characters, and never longer than `max`. The screen shows it as plain text.
 */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return ''
  const line = raw
    .slice(0, max * 8)
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/[\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim()
  const chars = [...line]
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : line
}

function count(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(99_999, Math.max(0, Math.floor(raw))) : 0
}

const tagsOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw : []).map((tag) => cleanText(tag, 30)).filter(Boolean)

type Fields = Record<string, unknown>

/** What a list says of one server; null = the entry is left out. */
interface Entry {
  /** unique in its list */
  key: string
  link: string | null
  name: unknown
  fallbackName: string
  description?: unknown
  players: number
  maxPlayers: number
  playersInReview?: boolean
  tags?: string[]
  access: ServerAccess
  version?: unknown
  official?: boolean
}

/** Anything but a list is an error; an entry that is not understood is left out. */
function parseWith(mod: MultiplayerId, list: unknown, read: (s: Fields) => Entry | null): ListedServer[] {
  if (!Array.isArray(list)) throw new Error(`${mod}: unexpected data`)
  const found = new Map<string, ListedServer>()
  for (const item of list) {
    if (found.size === MAX_SERVERS) break
    const e = read((item ?? {}) as Fields)
    if (!e) continue
    const id = `${mod}:${e.key}`
    if (found.has(id)) continue
    found.set(id, {
      link: e.link,
      server: {
        id,
        mod,
        name: cleanText(e.name, 100) || e.fallbackName,
        description: cleanText(e.description, 600),
        players: e.players,
        maxPlayers: e.maxPlayers,
        playersInReview: e.playersInReview === true,
        tags: (e.tags ?? []).slice(0, 8),
        access: e.access,
        version: cleanText(e.version, 24) || null,
        official: e.official === true
      }
    })
  }
  return [...found.values()]
}

const serversOf = (raw: unknown): unknown => (raw as { servers?: unknown } | null)?.servers

/** AmericasM: a list of servers, each with an id that its link takes. */
function parseAmericasm(raw: unknown): ListedServer[] {
  return parseWith('americasm', raw, (s) => {
    const id = s.server_id
    if (typeof id !== 'string' || !AMERICASM_ID.test(id)) return null
    return {
      key: id,
      link: `americasm://connect/${id}`,
      name: s.name,
      fallbackName: id.slice(4, 12),
      description: s.description,
      players: count(s.players),
      maxPlayers: count(s.max_players),
      tags: tagsOf(s.tags),
      access: s.whitelisted === true ? 'whitelist' : 'open',
      version: s.server_version
    }
  })
}

/**
 * FasterMP: `join` is the address and `fingerprint` the server's certificate, both in the link of its website.
 * The build comes as a tag ("build-219"); the other technical tags say nothing to a player. `player_count`
 * counts players with hidden names, and the site leaves the numbers in `population_review` out of its ranking.
 */
function parseFastermp(raw: unknown): ListedServer[] {
  return parseWith('fastermp', serversOf(raw), (s) => {
    const address = cleanAddress(s.join)
    if (!address || typeof s.key !== 'string' || !HEX64.test(s.key)) return null
    if (typeof s.fingerprint !== 'string' || !HEX64.test(s.fingerprint)) return null
    const tags = tagsOf(s.tags)
    const maxPlayers = count(s.max_players)
    const named = Array.isArray(s.players) ? s.players.length : 0
    return {
      key: s.key,
      link: `sixm://join/${encodeURIComponent(address)}?fp=${s.fingerprint}`,
      name: s.name,
      fallbackName: s.key.slice(0, 8),
      description: s.description,
      players: Math.max(named, Math.min(maxPlayers, count(s.player_count))),
      maxPlayers,
      playersInReview: s.population_review === true,
      tags: tags.filter((tag) => !/^(min-)?build-|^first-join-/i.test(tag)),
      access: tags.some((tag) => /^(whitelist|allowlist)(ed)?$/i.test(tag)) ? 'whitelist' : 'open',
      version: tags.map((tag) => /^build-(\d+)$/i.exec(tag)?.[1]).find(Boolean)
    }
  })
}

/** VI:MP: address and version; its link takes the address. */
function parseVimp(raw: unknown): ListedServer[] {
  return parseWith('vimp', serversOf(raw), (s) => {
    const address = typeof s.ip === 'string' ? cleanAddress(`${s.ip}:${s.port}`) : null
    if (!address) return null
    return {
      key: address,
      link: `vimp://connect/${address}`,
      name: s.name,
      fallbackName: address,
      players: count(s.players),
      maxPlayers: count(s.max_players),
      access: s.locked === true ? 'password' : 'open',
      version: s.version,
      official: s.official === true
    }
  })
}

/** LeonidaMP: servers that stopped answering stay in the list for a while; the site calls them offline. */
function parseLeonidamp(raw: unknown): ListedServer[] {
  const stale = count((raw as Fields | null)?.staleAfterSeconds) || 90
  return parseWith('leonidamp', serversOf(raw), (s) => {
    const address = cleanAddress(s.address)
    if (!address || s.online !== true || count(s.ageSeconds) > stale) return null
    return {
      key: address,
      link: null,
      name: s.name,
      fallbackName: address,
      players: count(s.players),
      maxPlayers: count(s.maxPlayers),
      access: s.signIn === 'required' ? 'account' : 'open',
      version: s.version,
      official: s.official === true
    }
  })
}

export const MULTIPLAYERS: readonly Multiplayer[] = [
  {
    id: 'fastermp',
    name: 'FasterMP',
    site: 'https://fastermp.app',
    download: 'https://fastermp.app/download',
    directory: 'https://fastermp.app/api/servers',
    protocol: 'sixm://join',
    parse: parseFastermp
  },
  {
    id: 'vimp',
    name: 'VI:MP',
    site: 'https://vimp.app',
    download: 'https://vimp.app/#instalar',
    directory: 'https://masterlist.vimp.app/servers',
    protocol: 'vimp://connect',
    parse: parseVimp
  },
  {
    id: 'leonidamp',
    name: 'LeonidaMP',
    site: 'https://leonidamp.org',
    download: 'https://leonidamp.org/play/',
    directory: 'https://leonidamp.org/api/servers',
    protocol: null,
    parse: parseLeonidamp
  },
  {
    id: 'americasm',
    name: 'AmericasM',
    site: 'https://americasm.tech',
    download: 'https://americasm.tech/download',
    directory: 'https://americasm.tech/v1/directory',
    protocol: 'americasm://connect',
    parse: parseAmericasm
  }
]

/** Servers with players first; a number the mod itself does not trust yet does not count. */
export function byPlayers(a: GameServer, b: GameServer): number {
  const n = (s: GameServer): number => (s.playersInReview ? 0 : s.players)
  return n(b) - n(a) || Number(b.official) - Number(a.official) || a.name.localeCompare(b.name)
}

export async function fetchDirectory(mod: Multiplayer, url = mod.directory, timeoutMs = 15_000): Promise<ListedServer[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = await res.text()
  if (body.length > MAX_BYTES) throw new Error('unexpected data')
  return mod.parse(JSON.parse(body))
}
