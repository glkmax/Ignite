#!/usr/bin/env node
/**
 * Gera src/main/providers/catalogs/<port>.json: as opções de gráficos de um port (nome, descrição, página e
 * valores aceitos), tiradas da tabela SETTINGS do settings.rs do jogo no código do port.
 *
 * Por quê: o Larp, o Neo e o MiniXS gravam o settings.ini com cada opção descrita em comentários
 * ("; Values: ..."), e o launcher lê as opções do próprio arquivo. O Clancy (e o Clancy Launcher) e o
 * launcher do VODKA gravam só "chave = valor" (o do VODKA, só as que saíram do padrão); a descrição fica no
 * exe. O catálogo descreve essas chaves.
 *
 * Uso (rode de novo quando o port mudar a tabela):
 *   node scripts/port-graphics.mjs <port>            baixa o settings.rs do main com o gh
 *   node scripts/port-graphics.mjs <port> <arquivo>  usa um settings.rs local
 * <port>: clancy ou vodka
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** atLaunch: as de tamanho de saída (a resolução), que o launcher do port dá ao abrir e não ficam no arquivo */
const PORTS = {
  clancy: { repo: 'ka1qux/clancy-larp', path: 'crates/clancy-game/src/settings.rs', atLaunch: true },
  vodka: { repo: 'skuza-oss/vodka', path: 'crates/larp-game/src/settings.rs', atLaunch: false }
}
const PORT = process.argv[2]
if (!PORTS[PORT]) throw new Error(`port desconhecido: ${PORT} (${Object.keys(PORTS).join(', ')})`)
const { repo: REPO, path: PATH } = PORTS[PORT]
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'main', 'providers', 'catalogs', `${PORT}.json`)

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

let src
let commit = null
if (process.argv[3]) {
  src = readFileSync(process.argv[3], 'utf8')
} else {
  commit = gh(['api', `repos/${REPO}/commits?path=${PATH}&per_page=1`, '--jq', '.[0].sha']).trim()
  src = Buffer.from(gh(['api', `repos/${REPO}/contents/${PATH}?ref=${commit}`, '--jq', '.content']), 'base64').toString('utf8')
}

/** Lê uma string Rust a partir de `at` (na aspa); devolve o texto e onde parou. */
function rustString(s, at) {
  if (s[at] !== '"') throw new Error(`esperava aspas em ${at}: ${s.slice(at, at + 40)}`)
  let out = ''
  let i = at + 1
  for (; s[i] !== '"'; i++) {
    if (s[i] === '\\') {
      i++
      if (s[i] === 'n') out += '\n'
      else if (s[i] === '\n') {
        // continuação de linha: pula o recuo da próxima
        while (/\s/.test(s[i + 1])) i++
      } else out += s[i]
    } else out += s[i]
  }
  return { text: out, end: i + 1 }
}

/** Fecho do grupo que abre em `at` ( `(`, `[` ou `{` ), pulando strings e comentários. */
function closing(s, at) {
  const open = s[at]
  const close = { '(': ')', '[': ']', '{': '}' }[open]
  let depth = 0
  for (let i = at; i < s.length; i++) {
    const ch = s[i]
    if (ch === '"') {
      i = rustString(s, i).end - 1
    } else if (ch === '/' && s[i + 1] === '/') {
      i = s.indexOf('\n', i)
    } else if (ch === open) depth++
    else if (ch === close && --depth === 0) return i
  }
  throw new Error(`grupo sem fecho em ${at}`)
}

/** Divide os argumentos de nível de cima (vírgulas fora de grupos e strings). */
function topLevel(s) {
  const parts = []
  let start = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '"') i = rustString(s, i).end - 1
    else if (ch === '/' && s[i + 1] === '/') i = s.indexOf('\n', i)
    else if ('([{'.includes(ch)) i = closing(s, i)
    else if (ch === ',') {
      parts.push(s.slice(start, i))
      start = i + 1
    }
  }
  parts.push(s.slice(start))
  return parts.map((p) => p.replace(/\/\/[^\n]*/g, '').trim()).filter(Boolean)
}

/** O texto dos c("texto", valor) de uma lista. */
function choiceTexts(list) {
  const out = []
  const re = /\bc\(\s*"/g
  let m
  while ((m = re.exec(list))) out.push(rustString(list, m.index + m[0].length - 1).text)
  return out
}

/** Listas com nome: const NOME: &[Choice] = &[...]; */
const named = new Map()
for (const m of src.matchAll(/const ([A-Z_]+): &\[Choice\] = &\[/g)) {
  const at = m.index + m[0].length - 1
  named.set(m[1], choiceTexts(src.slice(at, closing(src, at) + 1)))
}
function choices(expr) {
  const e = expr.trim()
  if (e.startsWith('&[')) return choiceTexts(e)
  if (named.has(e)) return named.get(e)
  throw new Error(`lista de valores desconhecida: ${e.slice(0, 60)}`)
}
function str(expr) {
  const e = expr.trim()
  return rustString(e, 0).text
}

const start = src.indexOf('pub const SETTINGS: &[Setting] = &[')
if (start < 0) throw new Error('não achei a tabela SETTINGS')
const open = src.indexOf('&[', start + 'pub const SETTINGS: &[Setting] = '.length)
const table = src.slice(open + 2, closing(src, open + 1))

const options = []
for (const item of topLevel(table)) {
  let o
  if (item.startsWith('Setting')) {
    const body = item.slice(item.indexOf('{') + 1, item.lastIndexOf('}'))
    const f = Object.fromEntries(
      topLevel(body).map((p) => {
        const at = p.indexOf(':')
        return [p.slice(0, at).trim(), p.slice(at + 1).trim()]
      })
    )
    if (!PORTS[PORT].atLaunch && /OutputSize/.test(f.target ?? '')) continue
    o = {
      key: str(f.key),
      section: f.page === 'Page::Untested' ? 'untested' : 'picture',
      label: str(f.label),
      about: str(f.about),
      values: choices(f.choices)
    }
  } else {
    const m = /^([a-z_]+)\(/.exec(item)
    if (!m) throw new Error(`entrada desconhecida: ${item.slice(0, 60)}`)
    const args = topLevel(item.slice(m[0].length, item.lastIndexOf(')')))
    if (m[1] === 'untested') {
      o = { key: str(args[0]), section: 'untested', label: str(args[1]), about: str(args[2]), values: choices(args[5]) }
    } else if (m[1] === 'fov') {
      o = { key: str(args[0]), section: 'picture', label: str(args[1]), about: str(args[2]), values: named.get('FOV') }
    } else {
      throw new Error(`construtor desconhecido: ${m[1]}() — ensine este script`)
    }
  }
  o.values = o.values.filter((v) => v.toLowerCase() !== 'default')
  options.push(o)
}

const out = {
  source: `${REPO}/${PATH}`,
  commit,
  options
}
writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`)
console.log(`${options.length} opções (${options.filter((o) => o.section === 'untested').length} não testadas) → ${OUT}`)
