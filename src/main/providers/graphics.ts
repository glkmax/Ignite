/**
 * Gráficos dos ports: o settings.ini que todo port da família Larp (Larp, LarpCity Neo, Clancy, VODKA,
 * MiniXS) grava em data/<TitleId>/ na primeira vez que abre.
 *
 * Nada aqui é uma lista fixa de opções: o próprio arquivo diz o que o port tem. O modelo que o port grava
 * descreve cada opção em comentários, assim (larp-hle/src/settings/file.rs, default_text):
 *
 *   [picture]
 *
 *   ; Upscaler. What answers the title's upscaler...
 *   ; Values: default, off, dlss, fsr, xess. Takes effect at the next start (...).
 *   upscaler = default
 *
 * Então cada port informa as próprias opções e os próprios valores (XeSS num, DittoSR noutro; frame
 * generation até 4x ou até 6x). Levar as configurações de um port para outro aplica só o que o outro
 * tem, com um valor que ele aceita; o resto fica de fora, com o motivo.
 *
 * Port que grava só "chave = valor" (o Clancy e o VODKA: a descrição fica no exe) ganha um catálogo com as
 * mesmas informações (catalogs/, gerado por scripts/port-graphics.mjs). No Clancy, o arquivo manda: aparecem
 * só as chaves que ele tem, e a descrição do próprio arquivo vale mais que a do catálogo. O VODKA grava só o
 * que saiu do padrão (sparse): aparecem todas as do catálogo, e a troca de uma que falta cria a linha.
 *
 * Fica de fora o que é desta máquina, como no export do próprio Larp (settings/share.rs): a seção
 * [layer], pastas, caminhos, DLLs, dispositivos e os orçamentos de memória da placa.
 * Sem Electron aqui (testável no Vitest).
 */
import { existsSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import type { GraphicsOption, GraphicsSkip } from '../../shared/ipc'
import clancyCatalog from './catalogs/clancy.json'
import vodkaCatalog from './catalogs/vodka.json'

/** Descrição de uma opção que o arquivo do port não traz. */
export type CatalogOption = Pick<GraphicsOption, 'key' | 'section' | 'label' | 'about' | 'values'>

/** Catálogo do Clancy (crates/clancy-game/src/settings.rs). */
export const CLANCY_CATALOG = clancyCatalog.options as CatalogOption[]

/**
 * Catálogo do VODKA (crates/larp-game/src/settings.rs do skuza-oss/vodka). O launcher dele grava no
 * settings.ini só as opções fora do padrão: as outras vêm do catálogo, no padrão do port.
 */
export const VODKA_CATALOG = vodkaCatalog.options as CatalogOption[]

/** Seções com as opções dos gráficos ([layer] é da máquina: pasta do cache, memória). */
const SECTIONS = ['picture', 'untested']
/** Orçamentos de memória: o tamanho certo é o da placa de cada PC (share.rs EXCLUDED). */
const EXCLUDED = ['stream_budget', 'card_budget']

/** Chave da máquina: não vai para o perfil nem vem dele (share.rs `excluded`). */
export function machineKey(key: string): boolean {
  const k = key.toLowerCase()
  return (
    EXCLUDED.includes(k) ||
    k.endsWith('_dir') ||
    k.endsWith('_id') ||
    ['path', 'folder', 'dll', 'device', 'guid', 'serial'].some((w) => k.includes(w))
  )
}

/** Valor que é um caminho (unidade, UNC ou barra): nunca passa de um PC/port para outro. */
export function pathValue(v: string): boolean {
  return /^[A-Za-z]:/.test(v) || v.includes('\\') || v.includes('/')
}

/**
 * Valor de uma linha "chave = valor" sem o comentário do fim, como o port lê (file.rs split_value):
 * `;` ou `#` começam um comentário; entre aspas, o valor vai até a aspa que fecha.
 */
export function splitValue(raw: string): { value: string; comment: string | null } {
  const lead = raw.length - raw.trimStart().length
  const rest = raw.slice(lead)
  if (rest.startsWith('"')) {
    const inner = rest.slice(1)
    const quotes = [...inner.matchAll(/"/g)].map((m) => m.index!)
    const end =
      quotes.find((at) => /^\s*[;#]/.test(inner.slice(at + 1))) ?? [...quotes].reverse().find((at) => inner.slice(at + 1).trim() === '')
    if (end !== undefined) {
      const after = inner.slice(end + 1)
      const c = after.search(/[;#]/)
      return { value: inner.slice(0, end), comment: c >= 0 ? after.slice(c).trimEnd() : null }
    }
  }
  const c = raw.search(/[;#]/)
  return { value: (c >= 0 ? raw.slice(0, c) : raw).trim(), comment: c >= 0 ? raw.slice(c).trimEnd() : null }
}

/** O valor como o port grava: entre aspas quando, sem elas, não seria lido de volta igual (file.rs written). */
function written(value: string): string {
  return /[;#]/.test(value) || value.trim() !== value || value.startsWith('"') ? `"${value}"` : value
}

function entry(line: string): { key: string; raw: string } | null {
  const t = line.trim()
  if (!t || /^[;#[]/.test(t)) return null
  const at = t.indexOf('=')
  if (at < 0) return null
  return { key: t.slice(0, at).trim(), raw: t.slice(at + 1) }
}

/**
 * "Values: default, off, dlss, fsr. Takes effect..." → valores (sem o default, que todo port aceita) e,
 * para números seguidos, o intervalo ("default, 0 to 100"). null = a linha não é a dos valores.
 */
export function parseValues(comment: string): { values: string[]; range: { min: number; max: number } | null } | null {
  const m = /Values:\s*(.*?)\.(?:\s+Takes effect\b.*)?$/.exec(comment.trim())
  if (!m) return null
  const values: string[] = []
  let range: { min: number; max: number } | null = null
  for (const piece of m[1].split(',').map((x) => x.trim())) {
    if (!piece || /^default\b/i.test(piece)) continue
    const r = /^(-?\d+) to (-?\d+)$/.exec(piece)
    if (r) range = { min: Number(r[1]), max: Number(r[2]) }
    else values.push(piece)
  }
  return { values, range }
}

/**
 * Opções dos gráficos que o settings.ini do port descreve, na ordem do arquivo, com o valor de agora
 * (a última linha da chave vale, como no port). Chave sem descrição no arquivo usa a do `catalog`; sem as
 * duas (ninguém diz os valores), fica de fora.
 */
export function parseGraphics(text: string, catalog: CatalogOption[] = [], sparse = false): GraphicsOption[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const out = new Map<string, GraphicsOption>()
  const described = new Map(catalog.map((o) => [o.key.toLowerCase(), o]))
  let section = ''
  let notes: string[] = []
  for (const line of lines) {
    const t = line.trim()
    const head = /^\[(.+)\]$/.exec(t)
    if (head) {
      section = head[1].trim().toLowerCase()
      notes = []
      continue
    }
    if (/^[;#]/.test(t)) {
      notes.push(t.replace(/^[;#]\s?/, ''))
      continue
    }
    const e = entry(line)
    if (!e) {
      notes = []
      continue
    }
    const value = splitValue(e.raw).value
    const known = out.get(e.key)
    if (known) {
      known.value = value
    } else if ((section === '' || SECTIONS.includes(section)) && !machineKey(e.key)) {
      // sem seção (o Clancy grava assim) só o catálogo diz a página
      const at = section ? notes.findIndex((n) => parseValues(n) !== null) : -1
      if (at >= 0) {
        const { values, range } = parseValues(notes[at])!
        const first = notes.find((_, i) => i !== at) ?? e.key
        const dot = first.indexOf('. ')
        out.set(e.key, {
          key: e.key,
          section: section as GraphicsOption['section'],
          label: (dot > 0 ? first.slice(0, dot) : first.replace(/\.$/, '')).trim(),
          about: dot > 0 ? first.slice(dot + 2).trim() : '',
          values,
          range,
          value
        })
      } else if (described.has(e.key.toLowerCase())) {
        const d = described.get(e.key.toLowerCase())!
        out.set(e.key, { ...d, key: e.key, values: [...d.values], range: null, value })
      }
    }
    notes = []
  }
  if (!sparse) return [...out.values()]
  // arquivo só com o que saiu do padrão: todas as do catálogo, na ordem dele; as que faltam, no padrão
  const all = catalog
    .filter((d) => !machineKey(d.key))
    .map((d) => out.get(d.key) ?? { ...d, values: [...d.values], range: null, value: 'default' })
  const listed = new Set(all.map((o) => o.key))
  return [...all, ...[...out.values()].filter((o) => !listed.has(o.key))]
}

/** O texto exato que o port aceita para `value` nessa opção (sem diferenciar maiúsculas); null = não aceita. */
export function accepted(o: GraphicsOption, value: string): string | null {
  const v = value.trim()
  if (v.toLowerCase() === 'default') return 'default'
  if (pathValue(v)) return null
  const hit = o.values.find((x) => x.toLowerCase() === v.toLowerCase())
  if (hit) return hit
  if (o.range && /^-?\d+$/.test(v)) {
    const n = Number(v)
    if (n >= o.range.min && n <= o.range.max) return String(n)
  }
  return null
}

/** As configurações de um port, para guardar como perfil: chave → valor ("default" = o do port). */
export function snapshot(options: GraphicsOption[]): Record<string, string> {
  return Object.fromEntries(
    options.filter((o) => !pathValue(o.value) && !(o.launcher && !o.value)).map((o) => [o.key, o.value || 'default'])
  )
}

export interface GraphicsPlan {
  /** o que muda no arquivo: chave → valor no texto do port */
  set: Record<string, string>
  /** opções do perfil que o port tem, com um valor que ele aceita (inclusive as que já estavam assim) */
  applied: string[]
  /** opções do perfil que ficaram de fora */
  skipped: GraphicsSkip[]
}

/** O que aplicar um perfil (chave → valor) faz num port: só opções que ele tem, com valores que ele aceita. */
export function plan(profile: Record<string, string>, options: GraphicsOption[]): GraphicsPlan {
  const byKey = new Map(options.map((o) => [o.key.toLowerCase(), o]))
  const out: GraphicsPlan = { set: {}, applied: [], skipped: [] }
  for (const [key, value] of Object.entries(profile)) {
    if (machineKey(key)) continue
    const o = byKey.get(key.toLowerCase())
    if (!o) {
      out.skipped.push({ key, value, reason: 'missing' })
      continue
    }
    // do launcher do port sem valor para escolher (a qualidade ultra do Clancy ligada): fica como está
    if (o.launcher && o.values.length === 0) {
      out.skipped.push({ key: o.key, value, reason: 'launcher', label: o.label })
      continue
    }
    const v = accepted(o, value)
    if (v === null) {
      out.skipped.push({ key: o.key, value, reason: 'value', label: o.label })
      continue
    }
    out.applied.push(o.key)
    if (v.toLowerCase() !== (o.value || 'default').toLowerCase()) out.set[o.key] = v
  }
  return out
}

/**
 * Troca valores no texto do settings.ini como o menu do port faz (file.rs set): a última linha da chave
 * ganha o valor novo e mantém o comentário do fim; todo o resto (comentários, ordem, CRLF/LF, BOM) fica.
 * Uma chave que não está no arquivo (o VODKA só grava o que saiu do padrão) entra no fim da seção dela, como
 * o launcher do VODKA faz (settings.rs rewrite): `sectionOf` diz qual. Sem ela, a chave tem que existir.
 */
export function setGraphicsText(text: string, set: Record<string, string>, sectionOf?: (key: string) => string | undefined): string {
  const bom = text.startsWith('﻿') ? '﻿' : ''
  const body = bom ? text.slice(1) : text
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const lines = body.split(/\r?\n/)
  for (const [key, value] of Object.entries(set)) {
    let at = -1
    for (let i = lines.length - 1; i >= 0 && at < 0; i--) if (entry(lines[i])?.key === key) at = i
    if (at < 0) {
      const section = sectionOf?.(key)
      if (!section) throw new Error(`settings.ini: ${key}`)
      if (value.toLowerCase() === 'default') continue // fora do arquivo já é o padrão
      addToSection(lines, section, `${key} = ${written(value)}`)
      continue
    }
    const comment = splitValue(entry(lines[at])!.raw).comment
    const indent = /^\s*/.exec(lines[at])![0]
    lines[at] = `${indent}${key} = ${written(value)}${comment ? ` ${comment}` : ''}`
  }
  return bom + lines.join(eol)
}

/** Põe a linha depois da última opção da [seção]; sem a seção, cria no fim do arquivo. */
function addToSection(lines: string[], section: string, line: string): void {
  const head = lines.findLastIndex((l) => l.trim().toLowerCase() === `[${section}]`)
  if (head < 0) {
    // o arquivo termina com quebra de linha: a última "linha" vazia fica no fim
    const end = lines.length > 0 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length
    const gap = end > 0 && lines[end - 1].trim() !== '' ? [''] : []
    lines.splice(end, 0, ...gap, `[${section}]`, line)
    return
  }
  let next = lines.findIndex((l, i) => i > head && l.trimStart().startsWith('['))
  if (next < 0) next = lines.length
  let after = head
  for (let i = next - 1; i > head; i--) {
    if (entry(lines[i])) {
      after = i
      break
    }
  }
  lines.splice(after + 1, 0, line)
}

/**
 * Lê o settings.ini; null = o port ainda não o criou (nunca foi aberto). `sparse`: o arquivo só tem o que
 * saiu do padrão, e as outras opções vêm do catálogo.
 */
export async function readGraphics(file: string, catalog: CatalogOption[] = [], sparse = false): Promise<{ text: string; options: GraphicsOption[] } | null> {
  if (!existsSync(file)) return null
  const text = await readFile(file, 'utf8')
  return { text, options: parseGraphics(text, catalog, sparse) }
}

/** Grava as trocas por arquivo temporário (um erro no meio não deixa o arquivo pela metade). */
export async function writeGraphics(file: string, text: string, set: Record<string, string>, sectionOf?: (key: string) => string | undefined): Promise<void> {
  if (Object.keys(set).length === 0) return
  const after = setGraphicsText(text, set, sectionOf)
  if (after === text) return
  const tmp = `${file}.launcher-tmp`
  await writeFile(tmp, after, 'utf8')
  await rename(tmp, file)
}
