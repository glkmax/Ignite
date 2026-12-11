/**
 * Formato do install.json (ver resources/game/LEIA-ME.md): magnet + lista de passos.
 * Funções puras (sem Electron): lê, valida e resolve caminhos presos à pasta do jogo.
 */
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { t } from '../../shared/i18n'

export type StepSpec =
  | { id: string; label: string; type: 'magnet'; magnet: string; to: string }
  | { id: string; label: string; type: 'download'; urls: string[]; to: string }
  | { id: string; label: string; type: 'extract'; archive: string; to: string; flatten: boolean }
  | { id: string; label: string; type: 'move'; from: string; to: string }
  | { id: string; label: string; type: 'delete'; paths: string[] }

export interface InstallPlan {
  /** magnet do primeiro passo (type "magnet"); vazio = não configurado */
  magnet: string
  /** label do passo do magnet */
  magnetLabel: string
  /** passos depois do download */
  steps: StepSpec[]
}

const ID_RE = /^[a-z0-9][a-z0-9-_]{0,39}$/i

function fail(where: string, msg: string): never {
  throw new Error(`install.json: ${where}: ${msg}`)
}

function text(v: unknown, where: string): string {
  if (typeof v !== 'string' || !v.trim()) fail(where, t().download.planRequiredText)
  return v.trim()
}

function textList(v: unknown, where: string): string[] {
  if (!Array.isArray(v) || v.length === 0) fail(where, t().download.planNeedsList)
  return v.map((x, i) => text(x, `${where}[${i}]`))
}

export function parsePlan(raw: string): InstallPlan {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (err) {
    fail(t().download.planFile, t().download.planInvalidJson((err as Error).message))
  }
  if (typeof json !== 'object' || json === null) fail(t().download.planFile, t().download.planNeedsObject)
  const obj = json as Record<string, unknown>
  const list = Array.isArray(json) ? json : (obj.steps ?? [])
  if (!Array.isArray(list)) fail('steps', t().download.planNeedsArray)
  let magnet = ''
  let magnetLabel = t().download.defaultMagnetLabel

  const seen = new Set<string>()
  const steps = list.flatMap((entry, i): StepSpec[] => {
    const where = `steps[${i}]`
    if (typeof entry !== 'object' || entry === null) fail(where, t().download.planNeedsObject)
    const s = entry as Record<string, unknown>
    const id = text(s.id, `${where}.id`)
    if (!ID_RE.test(id)) fail(`${where}.id`, t().download.planIdChars)
    if (seen.has(id)) fail(`${where}.id`, t().download.planIdRepeated(id))
    seen.add(id)
    const label = text(s.label ?? id, `${where}.label`)
    if (s.type === 'magnet') {
      const m = typeof s.magnet === 'string' ? s.magnet.trim() : ''
      if (m && !m.toLowerCase().startsWith('magnet:?')) fail(`${where}.magnet`, t().download.planMagnetPrefix)
      if (i !== 0) {
        // magnet secundário (extras): baixa para "to" durante os passos pós-download
        return [{ id, label, type: 'magnet', magnet: text(m, `${where}.magnet`), to: text(s.to ?? '{game}', `${where}.to`) }]
      }
      magnet = m
      magnetLabel = label
      return []
    }
    switch (s.type) {
      case 'download': {
        const urls = s.urls !== undefined ? textList(s.urls, `${where}.urls`) : [text(s.url, `${where}.url`)]
        for (const u of urls) {
          if (!/^https?:\/\//i.test(u)) fail(`${where}.urls`, t().download.planHttpOnly(u.slice(0, 40)))
        }
        return [{ id, label, type: 'download', urls, to: text(s.to ?? '{game}', `${where}.to`) }]
      }
      case 'extract':
        return [{
          id,
          label,
          type: 'extract',
          archive: text(s.archive, `${where}.archive`),
          to: text(s.to ?? '{game}', `${where}.to`),
          flatten: s.flatten !== false
        }]
      case 'move':
        return [{ id, label, type: 'move', from: text(s.from, `${where}.from`), to: text(s.to, `${where}.to`) }]
      case 'delete':
        return [{ id, label, type: 'delete', paths: s.paths !== undefined ? textList(s.paths, `${where}.paths`) : [text(s.path, `${where}.path`)] }]
      default:
        fail(`${where}.type`, t().download.planUnknownType(String(s.type)))
    }
  })
  return { magnet, magnetLabel, steps }
}

/**
 * Caminhos que os passos do plano movem, apagam ou baixam por cima (absolutos, dentro da pasta do jogo).
 * Um arquivo do torrent nesses caminhos (ou dentro deles) muda de propósito: a verificação não o acusa.
 * `fileName` dá o nome do arquivo de uma URL (o mesmo do passo `download`).
 */
export function planTouchedPaths(steps: StepSpec[], gameDir: string, fileName: (url: string) => string): string[] {
  const out: string[] = []
  const add = (p: string): void => {
    try {
      out.push(resolveInGame(gameDir, p))
    } catch {
      // caminho fora da pasta: o próprio passo falharia; nada a pular
    }
  }
  for (const s of steps) {
    switch (s.type) {
      case 'move':
        add(s.from)
        add(s.to)
        break
      case 'delete':
        s.paths.forEach(add)
        break
      case 'download':
        for (const u of s.urls) {
          try {
            add(`${s.to}/${fileName(u)}`)
          } catch {
            // URL sem nome de arquivo
          }
        }
        break
    }
  }
  return out
}

/** `path` é um dos caminhos ou está dentro de um deles? */
export function isUnder(path: string, roots: string[]): boolean {
  const p = resolve(path).toLowerCase()
  return roots.some((r) => {
    const root = resolve(r).toLowerCase()
    return p === root || p.startsWith(root.endsWith(sep) ? root : root + sep)
  })
}

/**
 * Expande {game} e garante que o caminho fica dentro da pasta do jogo
 * (um install.json errado não consegue apagar nem escrever fora dela).
 */
export function resolveInGame(gameDir: string, value: string): string {
  const base = resolve(gameDir)
  const path = resolve(base, value.replaceAll('{game}', base))
  const rel = relative(base, path)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(t().download.pathOutsideGame(value))
  return path
}
