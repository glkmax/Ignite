/**
 * Markdown das releases do GitHub → blocos simples, sem HTML. A tela monta os elementos React a partir
 * daqui (nada de innerHTML): título, parágrafo, lista (aninhada), citação, código, régua.
 * Puro e testado no Vitest.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }

export interface ListItem {
  c: Inline[]
  /** sublista */
  sub: Block | null
}

export type Block =
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'list'; ordered: boolean; items: ListItem[] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'pre'; v: string }
  | { t: 'hr' }

const LIST_RE = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const FENCE_RE = /^\s{0,3}(```|~~~)/
const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/

/** HTML solto do GitHub (details, br, img) vira texto puro: só some a marcação. */
function stripTags(line: string): string {
  return line.replace(/<\/?[a-z][^>]*>/gi, '')
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n').map(stripTags)
  return parseLines(lines)
}

function indentOf(s: string): number {
  return s.replace(/\t/g, '    ').match(/^ */)![0].length
}

function parseLines(lines: string[]): Block[] {
  const out: Block[] = []
  let i = 0
  let para: string[] = []
  const flush = (): void => {
    if (para.length) out.push({ t: 'p', c: parseInline(para.join(' ').trim()) })
    para = []
  }
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      flush()
      i++
      continue
    }
    if (FENCE_RE.test(line)) {
      flush()
      const fence = FENCE_RE.exec(line)![1]
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++])
      i++
      out.push({ t: 'pre', v: body.join('\n') })
      continue
    }
    // tabela: mantém as linhas como estão, em fonte fixa
    if (/^\s*\|/.test(line)) {
      flush()
      const body: string[] = []
      while (i < lines.length && /^\s*\|/.test(lines[i])) body.push(lines[i++].trim())
      out.push({ t: 'pre', v: body.filter((l) => !/^\|[\s:|-]+\|$/.test(l)).join('\n') })
      continue
    }
    const h = HEADING_RE.exec(line)
    if (h) {
      flush()
      out.push({ t: 'h', level: h[1].length, c: parseInline(h[2]) })
      i++
      continue
    }
    if (HR_RE.test(line)) {
      flush()
      out.push({ t: 'hr' })
      i++
      continue
    }
    if (/^\s{0,3}>/.test(line)) {
      flush()
      const body: string[] = []
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}>\s?/, ''))
      out.push({ t: 'quote', blocks: parseLines(body) })
      continue
    }
    if (LIST_RE.test(line)) {
      flush()
      const start = i
      const base = indentOf(line)
      i++
      // a lista vai até uma linha em branco seguida de algo que não é item, ou um bloco de outro tipo
      while (i < lines.length) {
        const l = lines[i]
        if (!l.trim()) {
          const next = lines.slice(i + 1).find((x) => x.trim())
          if (next !== undefined && (LIST_RE.test(next) || indentOf(next) > base)) {
            i++
            continue
          }
          break
        }
        if (LIST_RE.test(l) || indentOf(l) > base) {
          i++
          continue
        }
        if (HEADING_RE.test(l) || FENCE_RE.test(l) || /^\s{0,3}>/.test(l)) break
        i++ // continuação do texto do item, sem recuo
      }
      out.push(parseList(lines.slice(start, i).filter((l) => l.trim())))
      continue
    }
    para.push(line.trim())
    i++
  }
  flush()
  return out
}

function parseList(lines: string[]): Block {
  const base = indentOf(lines[0])
  const ordered = /^\d/.test(LIST_RE.exec(lines[0])![2])
  const items: ListItem[] = []
  let text: string[] = []
  let child: string[] = []
  const push = (): void => {
    if (!text.length) return
    items.push({ c: parseInline(text.join(' ')), sub: child.length ? parseList(child) : null })
    text = []
    child = []
  }
  for (const l of lines) {
    const m = LIST_RE.exec(l)
    const ind = indentOf(l)
    if (m && ind <= base + 1) {
      push()
      text.push(m[3].trim())
    } else if (m || child.length) {
      child.push(l)
    } else {
      text.push(l.trim())
    }
  }
  push()
  return { t: 'list', ordered, items }
}

/** Só https vira link clicável; o resto fica como texto. */
export function safeHref(href: string): string | null {
  try {
    const u = new URL(href)
    return u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

const INLINE_RE = /(`+)([^`]+?)\1|\*\*(.+?)\*\*|__(.+?)__|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])|(https:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/

export function parseInline(src: string): Inline[] {
  const out: Inline[] = []
  let rest = src
  while (rest) {
    const m = INLINE_RE.exec(rest)
    if (!m) {
      out.push({ t: 'text', v: rest })
      break
    }
    if (m.index > 0) out.push({ t: 'text', v: rest.slice(0, m.index) })
    if (m[2] !== undefined) out.push({ t: 'code', v: m[2] })
    else if (m[3] !== undefined || m[4] !== undefined) out.push({ t: 'strong', c: parseInline(m[3] ?? m[4]) })
    else if (m[5] !== undefined) {
      const href = safeHref(m[6])
      // imagem ![alt](src): fica só o texto alternativo
      const isImage = m.index > 0 && rest[m.index - 1] === '!'
      if (isImage && out.length && out[out.length - 1].t === 'text') {
        const last = out[out.length - 1] as { t: 'text'; v: string }
        last.v = last.v.slice(0, -1)
      }
      out.push(href && !isImage ? { t: 'link', href, c: parseInline(m[5]) } : { t: 'text', v: m[5] })
    } else if (m[7] !== undefined || m[8] !== undefined) out.push({ t: 'em', c: parseInline(m[7] ?? m[8]) })
    else if (m[9] !== undefined) {
      const href = safeHref(m[9])
      out.push(href ? { t: 'link', href, c: [{ t: 'text', v: m[9].replace(/^https:\/\/(www\.)?/, '') }] } : { t: 'text', v: m[9] })
    }
    rest = rest.slice(m.index + m[0].length)
  }
  return out
}

/** Texto puro (para busca e resumo). */
export function inlineText(c: Inline[]): string {
  return c.map((x) => (x.t === 'text' || x.t === 'code' ? x.v : inlineText(x.c))).join('')
}

/**
 * Release bilíngue ("Português abaixo", "## Novidades da 1.6.1"): separa a parte em português,
 * que a tela mostra primeiro. Sem seção em português, `pt` = null.
 */
export function splitPortuguese(notes: string): { pt: string | null; original: string } {
  const lines = notes.replace(/\r\n?/g, '\n').split('\n')
  const at = lines.findIndex((l) => /^\s{0,3}#{1,6}\s+.*(novidades|portugu[eê]s|pt-?br|mudan[cç]as|o que mudou)/i.test(l))
  if (at <= 0) return { pt: null, original: notes }
  return { pt: lines.slice(at).join('\n').trim(), original: lines.slice(0, at).join('\n').trim() }
}
