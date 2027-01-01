import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

/** Escolhas do jogador nas Configurações que não são do jogo nem do idioma. */
export interface Prefs {
  /** Jogar fecha o Ignite em vez de minimizar (o port segue rodando: é aberto destacado) */
  closeOnPlay: boolean
  /** Play gives every port the Ultimate Edition and the Vice City Pack (see providers/addons.ts) */
  forceAddons: boolean
  /** Ignite version in which the player asked not to see the support popup again; another version shows it again */
  supportHiddenIn?: string
}

export const DEFAULT_PREFS: Prefs = { closeOnPlay: false, forceAddons: false }

/** Lê o JSON gravado; o que faltar ou vier com tipo errado fica no padrão. */
export function parsePrefs(text: string): Prefs {
  try {
    const raw = JSON.parse(text) as Partial<Record<keyof Prefs, unknown>> | null
    const hidden = raw?.supportHiddenIn
    return {
      closeOnPlay: raw?.closeOnPlay === true,
      forceAddons: raw?.forceAddons === true,
      ...(typeof hidden === 'string' && hidden ? { supportHiddenIn: hidden } : {}) }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

/** userData/preferencias.json */
const file = (): string => join(app.getPath('userData'), 'preferencias.json')

let prefs: Prefs = { ...DEFAULT_PREFS }

export function initPrefs(): Prefs {
  try {
    prefs = parsePrefs(readFileSync(file(), 'utf8'))
  } catch {
    prefs = { ...DEFAULT_PREFS } // sem arquivo = padrão
  }
  return prefs
}

export function getPrefs(): Prefs {
  return prefs
}

export function setPrefs(next: Partial<Prefs>): Prefs {
  prefs = { ...prefs, ...next }
  try {
    writeFileSync(file(), JSON.stringify(prefs))
  } catch {
    // não gravou: vale só até fechar
  }
  return prefs
}
