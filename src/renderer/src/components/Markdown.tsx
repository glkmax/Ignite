import { Fragment, useMemo } from 'react'
import { parseMarkdown, type Block, type Inline } from '../lib/markdown'
import { useLauncher } from '../store/launcher'

/** Changelog do GitHub como elementos React (sem innerHTML). Links abrem no navegador do sistema. */
export function Markdown({ text }: { text: string }): React.JSX.Element {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  return <div className="md">{blocks.map((b, i) => renderBlock(b, i))}</div>
}

function renderBlock(b: Block, key: number): React.JSX.Element {
  switch (b.t) {
    case 'h': {
      const Tag = b.level <= 2 ? 'h3' : 'h4'
      return <Tag key={key}>{renderInline(b.c)}</Tag>
    }
    case 'p':
      return <p key={key}>{renderInline(b.c)}</p>
    case 'list': {
      const Tag = b.ordered ? 'ol' : 'ul'
      return (
        <Tag key={key}>
          {b.items.map((it, i) => (
            <li key={i}>
              {renderInline(it.c)}
              {it.sub && renderBlock(it.sub, 0)}
            </li>
          ))}
        </Tag>
      )
    }
    case 'quote':
      return <blockquote key={key}>{b.blocks.map((x, i) => renderBlock(x, i))}</blockquote>
    case 'pre':
      return (
        <pre key={key}>
          <code>{b.v}</code>
        </pre>
      )
    case 'hr':
      return <hr key={key} />
  }
}

function renderInline(c: Inline[]): React.ReactNode {
  return c.map((x, i) => {
    switch (x.t) {
      case 'text':
        return <Fragment key={i}>{x.v}</Fragment>
      case 'code':
        return <code key={i}>{x.v}</code>
      case 'strong':
        return <strong key={i}>{renderInline(x.c)}</strong>
      case 'em':
        return <em key={i}>{renderInline(x.c)}</em>
      case 'link':
        return <Link key={i} href={x.href}>{renderInline(x.c)}</Link>
    }
  })
}

function Link({ href, children }: { href: string; children: React.ReactNode }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  return (
    <a
      href={href}
      title={href}
      onClick={(e) => {
        e.preventDefault()
        void act('shell:openLink', href)
      }}
    >
      {children}
    </a>
  )
}
