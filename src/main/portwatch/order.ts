/**
 * Ordem da lista de ports: o recomendado para este PC primeiro; depois pela posição no ranking do actiVIty;
 * sem posição, pelo % na corrida do PortWatch; sem nenhum dos dois, a ordem do providers.json.
 */
export interface Ranked {
  portwatch: { recommended: boolean; race: number | null } | null
  activity: { recommended: boolean; rank: number | null } | null
}

export function byRanking<T extends Ranked>(list: T[]): T[] {
  const key = (p: T, i: number): [number, number, number, number] => {
    const recommended = p.portwatch?.recommended || p.activity?.recommended ? 0 : 1
    const rank = p.activity?.rank ?? null
    const race = p.portwatch?.race ?? null
    // grupos: com posição no actiVIty, só com corrida no PortWatch, sem nada
    if (rank !== null) return [recommended, 0, rank, i]
    if (race !== null) return [recommended, 1, -race, i]
    return [recommended, 2, 0, i]
  }
  return list
    .map((p, i) => ({ p, k: key(p, i) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.k[3] - b.k[3])
    .map((x) => x.p)
}
