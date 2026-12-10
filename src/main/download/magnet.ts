/**
 * Tamanho que o próprio link magnético pode trazer: o parâmetro opcional `xl` (exact length, em bytes).
 * A maioria dos magnets não traz; aí o tamanho real só chega com os metadados do torrent.
 */
export function magnetLength(magnet: string): number | null {
  const q = magnet.indexOf('?')
  if (!magnet.toLowerCase().startsWith('magnet:') || q < 0) return null
  for (const part of magnet.slice(q + 1).split('&')) {
    const [k, v] = part.split('=')
    if (k?.toLowerCase() === 'xl' && v && /^\d+$/.test(v)) {
      const n = Number(v)
      return Number.isSafeInteger(n) && n > 0 ? n : null
    }
  }
  return null
}
