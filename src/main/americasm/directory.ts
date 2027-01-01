import type { GameServer } from '../../shared/ipc'

/** AmericasM (americasm.tech): the multiplayer mod whose public servers the Servers screen lists. */
export const AMERICASM = 'https://americasm.tech'

/** The directory is a few KB; anything much bigger is not it. */
const MAX_BYTES = 2_000_000
const MAX_SERVERS = 500

const SERVER_ID = /^cta:[0-9a-f]{32}$/

/** The link AmericasM registers in Windows. null = not a server id: nothing is opened. */
export function joinLink(id: unknown): string | null {
  return typeof id === 'string' && SERVER_ID.test(id) ? `americasm://connect/${id}` : null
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

/** Servers with players first. Entries without a valid id are left out; anything but a list is an error. */
export function parseDirectory(raw: unknown): GameServer[] {
  if (!Array.isArray(raw)) throw new Error('AmericasM: unexpected data')
  const found = new Map<string, GameServer>()
  for (const item of raw) {
    if (found.size === MAX_SERVERS) break
    const s = (item ?? {}) as Record<string, unknown>
    if (!joinLink(s.server_id) || found.has(s.server_id as string)) continue
    const id = s.server_id as string
    found.set(id, {
      id,
      name: cleanText(s.name, 100) || id.slice(4, 12),
      description: cleanText(s.description, 600),
      players: count(s.players),
      maxPlayers: count(s.max_players),
      tags: (Array.isArray(s.tags) ? s.tags : []).map((tag) => cleanText(tag, 30)).filter(Boolean).slice(0, 8),
      whitelisted: s.whitelisted === true
    })
  }
  return [...found.values()].sort((a, b) => b.players - a.players || a.name.localeCompare(b.name))
}

export async function fetchDirectory(base = AMERICASM, timeoutMs = 15_000): Promise<GameServer[]> {
  const res = await fetch(`${base}/v1/directory`, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`AmericasM: HTTP ${res.status}`)
  const body = await res.text()
  if (body.length > MAX_BYTES) throw new Error('AmericasM: unexpected data')
  return parseDirectory(JSON.parse(body))
}
