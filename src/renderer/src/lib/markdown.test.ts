import { describe, expect, it } from 'vitest'
import { inlineText, parseInline, parseMarkdown, safeHref, splitPortuguese } from './markdown'

describe('markdown das releases', () => {
  it('título, lista aninhada com continuação, parágrafo', () => {
    const md = [
      '## What\'s new in 1.6.2',
      '',
      '- **8 GB cards:** no more FPS collapse',
      '  after a while.',
      '- **Fewer crashes:**',
      '  - water on NVIDIA;',
      '  - DirectStorage;',
      '- Lighter audio',
      '',
      'Note: first start is slower.'
    ].join('\n')
    const b = parseMarkdown(md)
    expect(b.map((x) => x.t)).toEqual(['h', 'list', 'p'])
    const list = b[1] as Extract<(typeof b)[number], { t: 'list' }>
    expect(list.items).toHaveLength(3)
    expect(inlineText(list.items[0].c)).toBe('8 GB cards: no more FPS collapse after a while.')
    expect(list.items[1].sub && list.items[1].sub.t === 'list' && list.items[1].sub.items.length).toBe(2)
  })
  it('citação com lista dentro, código em bloco, régua', () => {
    const b = parseMarkdown('> - **For:** NVIDIA\n> - **Zips:** `a.zip`\n\n```\nlarp.exe --x\n```\n\n---\n\nfim')
    expect(b.map((x) => x.t)).toEqual(['quote', 'pre', 'hr', 'p'])
    const q = b[0] as Extract<(typeof b)[number], { t: 'quote' }>
    expect(q.blocks[0].t).toBe('list')
    expect((b[1] as { v: string }).v).toBe('larp.exe --x')
  })
  it('inline: negrito, código, link https, sem javascript:, snake_case não vira itálico', () => {
    const c = parseInline('**bold** `code` [report](https://www.virustotal.com/x) [x](javascript:alert(1)) stream_budget_low *it*')
    expect(c.map((x) => x.t)).toEqual(['strong', 'text', 'code', 'text', 'link', 'text', 'text', 'text', 'em'])
    expect(c.find((x) => x.t === 'link')).toMatchObject({ href: 'https://www.virustotal.com/x' })
    expect(inlineText(c)).toContain('stream_budget_low')
    expect(safeHref('http://x.com')).toBeNull()
  })
  it('URL solta do GitHub vira link; HTML some', () => {
    const b = parseMarkdown('<details><summary>Full Changelog</summary> https://github.com/a/b/compare/v1...v2.</details>')
    const p = b[0] as Extract<(typeof b)[number], { t: 'p' }>
    expect(p.c.find((x) => x.t === 'link')).toMatchObject({ href: 'https://github.com/a/b/compare/v1...v2' })
    expect(inlineText(p.c)).not.toContain('<')
  })
  it('release bilíngue: separa a parte em português', () => {
    const notes = '**Português abaixo.**\n\n## What\'s new\n\n- a\n\n## Novidades da 1.6.1\n\n- b'
    const s = splitPortuguese(notes)
    expect(s.pt).toBe('## Novidades da 1.6.1\n\n- b')
    expect(s.original).toContain("What's new")
    expect(splitPortuguese('## What\'s new\n- a').pt).toBeNull()
  })
})
