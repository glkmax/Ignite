/**
 * Formato do install.json (ver resources/game/LEIA-ME.md): magnet + lista de passos.
 * Funções puras (sem Electron): lê, valida e resolve caminhos presos à pasta do jogo.
 */
import { isAbsolute, relative, resolve } from 'node:path'

export type StepSpec =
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
  if (typeof v !== 'string' || !v.trim()) fail(where, 'obrigatório (texto)')
  return v.trim()
}

function textList(v: unknown, where: string): string[] {
  if (!Array.isArray(v) || v.length === 0) fail(where, 'precisa ser uma lista com pelo menos 1 item')
  return v.map((x, i) => text(x, `${where}[${i}]`))
}

export function parsePlan(raw: string): InstallPlan {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (err) {
    fail('arquivo', `JSON inválido (${(err as Error).message})`)
  }
  if (typeof json !== 'object' || json === null) fail('arquivo', 'precisa ser um objeto')
  const obj = json as Record<string, unknown>
  const list = Array.isArray(json) ? json : (obj.steps ?? [])
  if (!Array.isArray(list)) fail('steps', 'precisa ser uma lista')
  let magnet = ''
  let magnetLabel = 'Baixando o jogo'

  const seen = new Set<string>()
  const steps = list.flatMap((entry, i): StepSpec[] => {
    const where = `steps[${i}]`
    if (typeof entry !== 'object' || entry === null) fail(where, 'precisa ser um objeto')
    const s = entry as Record<string, unknown>
    const id = text(s.id, `${where}.id`)
    if (!ID_RE.test(id)) fail(`${where}.id`, 'use letras, números, - e _')
    if (seen.has(id)) fail(`${where}.id`, `"${id}" repetido`)
    seen.add(id)
    const label = text(s.label ?? id, `${where}.label`)
    if (s.type === 'magnet') {
      if (i !== 0) fail(`${where}.type`, 'o magnet precisa ser o primeiro item da lista')
      const m = typeof s.magnet === 'string' ? s.magnet.trim() : ''
      if (m && !m.toLowerCase().startsWith('magnet:?')) fail(`${where}.magnet`, 'precisa começar com "magnet:?"')
      magnet = m
      magnetLabel = label
      return []
    }
    switch (s.type) {
      case 'download': {
        const urls = s.urls !== undefined ? textList(s.urls, `${where}.urls`) : [text(s.url, `${where}.url`)]
        for (const u of urls) {
          if (!/^https?:\/\//i.test(u)) fail(`${where}.urls`, `só http(s) por enquanto: ${u.slice(0, 40)}`)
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
        fail(`${where}.type`, `"${String(s.type)}" desconhecido (use magnet, download, extract, move ou delete)`)
    }
  })
  return { magnet, magnetLabel, steps }
}

/**
 * Expande {game} e garante que o caminho fica dentro da pasta do jogo
 * (um install.json errado não consegue apagar nem escrever fora dela).
 */
export function resolveInGame(gameDir: string, value: string): string {
  const base = resolve(gameDir)
  const path = resolve(base, value.replaceAll('{game}', base))
  const rel = relative(base, path)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`Caminho fora da pasta do jogo: ${value}`)
  return path
}
