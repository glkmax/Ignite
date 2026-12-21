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
 * Troca valores num texto JSON e devolve o texto novo (2 espaços, sem BOM). Chave com pontos entra em
 * objeto dentro de objeto ("paths.gameDir" → { "paths": { "gameDir": … } }), criando o que faltar; o
 * resto do arquivo fica. Texto vazio = arquivo novo. JSON inválido (ou que não é um objeto) dá erro:
 * melhor parar do que apagar as configurações do port.
 */
export function setJsonText(text: string, set: Record<string, string>, file = 'JSON'): string {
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
export async function setIniKeys(file: string, set: Record<string, string>, format: 'ini' | 'json' = 'ini'): Promise<void> {
  const before = existsSync(file) ? await readFile(file, 'utf8') : ''
  const after = format === 'json' ? setJsonText(before, set, file) : setIniText(before, set)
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
