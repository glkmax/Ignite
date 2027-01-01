import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * Troca o valor de chaves num texto "chave = valor" e devolve o texto novo.
 * Mantém tudo o mais: comentários (; e #), ordem, outras chaves, quebra de linha (CRLF/LF) e BOM.
 * Chave que não existe entra antes da primeira [seção] (ou no fim, se não houver seções).
 */
export function setIniText(text: string, set: Record<string, string>): string {
  const bom = text.startsWith('﻿') ? '﻿' : ''
  const body = bom ? text.slice(1) : text
  const eol = body.includes('\r\n') ? '\r\n' : body.includes('\n') ? '\n' : '\r\n'
  const lines = body.length ? body.split(/\r?\n/) : []
  const endsWithEol = lines.length > 0 && lines[lines.length - 1] === ''
  if (endsWithEol) lines.pop()

  const missing = new Map(Object.entries(set).map(([k, v]) => [k.toLowerCase(), [k, v] as const]))
  let firstSection = -1
  let inSection = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*\[.*\]\s*$/.test(line)) {
      if (firstSection < 0) firstSection = i
      inSection = true
      continue
    }
    // só as chaves de fora das seções (as que o port lê como globais)
    if (inSection) continue
    const m = /^(\s*)([^;#=\s][^=]*?)(\s*=\s*)(.*)$/.exec(line)
    if (!m) continue
    const hit = missing.get(m[2].toLowerCase())
    if (!hit) continue
    lines[i] = `${m[1]}${m[2]}${m[3]}${hit[1]}`
    missing.delete(m[2].toLowerCase())
  }
  const added = [...missing.values()].map(([k, v]) => `${k} = ${v}`)
  if (added.length) lines.splice(firstSection < 0 ? lines.length : firstSection, 0, ...added)
  return bom + lines.join(eol) + (endsWithEol || added.length || !lines.length ? eol : '')
}

/**
 * Sets keys inside one [section] of an INI/TOML text and returns the new text; the keys of other sections,
 * comments, order, line breaks and BOM stay. A missing key goes at the end of the section; a missing section
 * goes right before the first of the `before` sections the file has, or else at the end of the file.
 * Values are written as given (TOML: `true`, `"text"`).
 */
export function setSectionText(text: string, section: string, set: Record<string, string>, before: readonly string[] = []): string {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const body = bom ? text.slice(1) : text
  const eol = body.includes('\r\n') ? '\r\n' : body.includes('\n') ? '\n' : '\r\n'
  const lines = body.length ? body.split(/\r?\n/) : []
  if (lines.length && lines[lines.length - 1] === '') lines.pop()

  const missing = new Map(Object.entries(set).map(([k, v]) => [k.toLowerCase(), [k, v] as const]))
  let start = -1
  let end = lines.length
  let beforeAt = -1
  const follow = new Set(before.map((b) => b.toLowerCase()))
  for (let i = 0; i < lines.length; i++) {
    const header = /^\s*\[([^\]]*)\]\s*(?:[#;].*)?$/.exec(lines[i])
    if (header) {
      if (start >= 0) {
        end = i
        break
      }
      const name = header[1].trim().toLowerCase()
      if (name === section.toLowerCase()) start = i
      else if (beforeAt < 0 && follow.has(name)) beforeAt = i
      continue
    }
    if (start < 0) continue
    const m = /^(\s*)([^;#=\s][^=]*?)(\s*=\s*)(.*)$/.exec(lines[i])
    const hit = m && missing.get(m[2].toLowerCase())
    if (!m || !hit) continue
    lines[i] = `${m[1]}${m[2]}${m[3]}${hit[1]}`
    missing.delete(m[2].toLowerCase())
  }
  const added = [...missing.values()].map(([k, v]) => `${k} = ${v}`)
  if (start < 0) {
    if (added.length && beforeAt >= 0) lines.splice(beforeAt, 0, `[${section}]`, ...added, '')
    else if (added.length) lines.push(...(lines.length ? [''] : []), `[${section}]`, ...added)
  } else {
    // after the section's last key, not after the blank lines that part it from the next one
    let at = end
    while (at > start + 1 && lines[at - 1].trim() === '') at--
    lines.splice(at, 0, ...added)
  }
  return bom + lines.join(eol) + eol
}

/**
 * Troca valores num texto JSON e devolve o texto novo (2 espaços, sem BOM). Chave com pontos entra em
 * objeto dentro de objeto ("paths.gameDir" → { "paths": { "gameDir": … } }), criando o que faltar; o
 * resto do arquivo fica. Texto vazio = arquivo novo. JSON inválido (ou que não é um objeto) dá erro:
 * melhor parar do que apagar as configurações do port.
 */
export function setJsonText(text: string, set: Record<string, string | boolean>, file = 'JSON'): string {
  const body = text.replace(/^\uFEFF/, '')
  let root: unknown = {}
  if (body.trim()) {
    try {
      root = JSON.parse(body)
    } catch (e) {
      throw new Error(`${file}: ${(e as Error).message}`)
    }
  }
  if (typeof root !== 'object' || root === null || Array.isArray(root)) throw new Error(`${file}: not a JSON object`)
  for (const [key, value] of Object.entries(set)) {
    const parts = key.split('.').filter(Boolean)
    let obj = root as Record<string, unknown>
    for (const p of parts.slice(0, -1)) {
      const next = obj[p]
      if (typeof next !== 'object' || next === null || Array.isArray(next)) obj[p] = {}
      obj = obj[p] as Record<string, unknown>
    }
    obj[parts[parts.length - 1]] = value
  }
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  return JSON.stringify(root, null, 2).replaceAll('\n', eol) + eol
}

/** Aplica no arquivo (cria se não existir), gravando por arquivo temporário para não deixar o arquivo pela metade. */
export async function setIniKeys(file: string, set: Record<string, string | boolean>, format: 'ini' | 'json' = 'ini'): Promise<void> {
  const before = existsSync(file) ? await readFile(file, 'utf8') : ''
  const after =
    format === 'json'
      ? setJsonText(before, set, file)
      : setIniText(before, Object.fromEntries(Object.entries(set).map(([k, v]) => [k, String(v)])))
  if (after === before) return
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.launcher-tmp`
  await writeFile(tmp, after, 'utf8')
  await rename(tmp, file)
}

/** Writes the whole file (created if missing), through a temp file; untouched when it already holds `content`. */
export async function setTextFile(file: string, content: string): Promise<void> {
  if (existsSync(file) && (await readFile(file, 'utf8')) === content) return
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.launcher-tmp`
  await writeFile(tmp, content, 'utf8')
  await rename(tmp, file)
}
