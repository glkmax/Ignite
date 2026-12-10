import { t } from '../../shared/i18n'
import type { Aria2Status } from './aria2-rpc'

export type MappedStatus =
  | { kind: 'followed'; nextGid: string }
  | { kind: 'resolving' }
  | { kind: 'downloading'; completed: number; total: number; speed: number; peers: number; seeders: number }
  | { kind: 'paused'; completed: number; total: number }
  | { kind: 'complete' }
  | { kind: 'error'; message: string }
  | { kind: 'removed' }

const num = (v: string | undefined): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Mensagens do aria2 traduzidas para o jogador (idioma atual); o resto passa como veio. */
function aria2ErrorMessage(s: Aria2Status): string {
  return (s.errorCode && t().download.errorCodes[s.errorCode]) || s.errorMessage || t().download.unknownError
}

/**
 * Converte o tellStatus do aria2 no estado que o launcher entende.
 * isMetadata = este GID ainda é o download dos metadados do magnet.
 */
export function mapStatus(s: Aria2Status, isMetadata: boolean): MappedStatus {
  if (s.followedBy && s.followedBy.length > 0) return { kind: 'followed', nextGid: s.followedBy[0] }

  const completed = num(s.completedLength)
  const total = num(s.totalLength)

  switch (s.status) {
    case 'active':
    case 'waiting': {
      if (isMetadata) return { kind: 'resolving' }
      // BitTorrent terminado entra em "seed"; para o launcher isso já é concluído
      if (s.seeder === 'true' || (total > 0 && completed >= total)) return { kind: 'complete' }
      return {
        kind: 'downloading',
        completed,
        total,
        speed: num(s.downloadSpeed),
        peers: num(s.connections),
        seeders: num(s.numSeeders)
      }
    }
    case 'paused':
      return isMetadata ? { kind: 'resolving' } : { kind: 'paused', completed, total }
    case 'complete':
      return isMetadata ? { kind: 'error', message: t().download.metadataNoDownload } : { kind: 'complete' }
    case 'error':
      return { kind: 'error', message: aria2ErrorMessage(s) }
    case 'removed':
    default:
      return { kind: 'removed' }
  }
}
