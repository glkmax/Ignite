import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'

/** O que sobrevive entre execuções do launcher. */
export interface PersistedState {
  installDir: string | null
  /** infoHash do torrent, conhecido depois dos metadados */
  infoHash: string | null
  download: 'none' | 'downloading' | 'paused' | 'complete'
  /** ids dos passos pós-download já concluídos */
  stepsDone: string[]
  speedLimitKiB: number
  /** último progresso conhecido: o aria2 só relê o .aria2 quando o download volta a andar */
  lastProgress: { completed: number; total: number } | null
  /** true = jogo apontado pelo jogador ("Já tenho o jogo"), não baixado pelo launcher */
  adopted: boolean
}

const DEFAULTS: PersistedState = {
  installDir: null,
  infoHash: null,
  download: 'none',
  stepsDone: [],
  speedLimitKiB: 0,
  lastProgress: null,
  adopted: false
}

function file(): string {
  return join(app.getPath('userData'), 'launcher-state.json')
}

export function loadState(): PersistedState {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Partial<PersistedState>
    return { ...DEFAULTS, ...raw, stepsDone: Array.isArray(raw.stepsDone) ? raw.stepsDone : [] }
  } catch {
    return { ...DEFAULTS }
  }
}

let timer: NodeJS.Timeout | null = null
let pending: PersistedState | null = null

/** Escrita atômica (tmp + rename), agrupada em 300 ms para não martelar o disco. */
export function saveState(state: PersistedState): void {
  pending = { ...state }
  if (timer) return
  timer = setTimeout(flushState, 300)
}

export function flushState(): void {
  if (timer) clearTimeout(timer)
  timer = null
  if (!pending) return
  const target = file()
  mkdirSync(dirname(target), { recursive: true })
  const tmp = `${target}.tmp`
  writeFileSync(tmp, JSON.stringify(pending, null, 2))
  renameSync(tmp, target)
  pending = null
}
