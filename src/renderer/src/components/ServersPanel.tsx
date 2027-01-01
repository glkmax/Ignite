import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Play, RefreshCw, Search } from 'lucide-react'
import { formatAgo, formatNumber } from '@shared/format'
import type { GameServer, ServerList } from '@shared/ipc'
import { norm } from '../lib/search'
import { useLauncher, useT } from '../store/launcher'

/*
 * Servers screen: the public AmericasM servers, with the same list and page as the ports.
 * The list is asked for when the screen opens and by the refresh button, never in the background.
 */

type Filter = 'all' | 'playing'

function ServerIcon({ name, size }: { name: string; size: number }): React.JSX.Element {
  // the first letter or digit: many names start with a tag in brackets
  const initial = name.match(/[\p{L}\p{N}]/u)?.[0] ?? '#'
  return (
    <span className="port-icon" style={{ '--size': `${size}px` } as React.CSSProperties} aria-hidden="true">
      <span className="port-icon__art">{initial.toUpperCase()}</span>
    </span>
  )
}

const isFull = (s: GameServer): boolean => s.maxPlayers > 0 && s.players >= s.maxPlayers

function ServerRow({ s, selected, onSelect }: { s: GameServer; selected: boolean; onSelect: () => void }): React.JSX.Element {
  const t = useT().servers
  const players = [formatNumber(s.players, 0), formatNumber(s.maxPlayers, 0)] as const
  const note = isFull(s) ? t.full : s.whitelisted ? t.whitelist : null
  const ref = useRef<HTMLLabelElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <label ref={ref} className="provider" data-selecionado={selected || undefined}>
      <input type="radio" name="server" className="provider__radio" checked={selected} onChange={onSelect} />
      <ServerIcon name={s.name} size={44} />
      <span className="provider__texto">
        <span className="provider__nome" title={s.name}>
          {s.name}
        </span>
        <span className="provider__meta num" data-tom={s.players > 0 ? 'ok' : undefined}>
          {note ? `${t.playersOf(...players)} · ${note}` : t.playersOn(...players)}
        </span>
      </span>
    </label>
  )
}

function ServerPage({ s, installed }: { s: GameServer; installed: boolean }): React.JSX.Element {
  const act = useLauncher((st) => st.act)
  const t = useT().servers
  return (
    <article className="ficha" aria-labelledby="server-name">
      <div className="ficha__page">
        <header className="ficha__topo">
          <ServerIcon name={s.name} size={112} />
          <div className="ficha__titulo">
            <h1 className="ficha__nome server__name" id="server-name" title={s.name}>
              {s.name}
            </h1>
            {s.description && <p className="ficha__descricao server__about">{s.description}</p>}
          </div>
          <div className="page-action">
            {installed ? (
              <button className="cta" onClick={() => void act('servers:join', s.id)}>
                <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" /> {t.join}
              </button>
            ) : (
              <>
                <button className="cta" onClick={() => void act('servers:openPage', 'download')}>
                  {t.download}
                </button>
                <span className="nota">{t.downloadNote}</span>
              </>
            )}
          </div>
        </header>

        <section className="card portwatch server__facts" aria-label={s.name}>
          <dl className="facts">
            <div className="fact">
              <dt>{t.players}</dt>
              <dd>
                <strong className="num">{t.playersOf(formatNumber(s.players, 0), formatNumber(s.maxPlayers, 0))}</strong>
                <span className="fact__bar" style={{ '--p': s.maxPlayers ? Math.min(1, s.players / s.maxPlayers) : 0 } as React.CSSProperties} aria-hidden="true" />
                {isFull(s) && <span className="nota">{t.full}</span>}
              </dd>
            </div>
            <div className="fact">
              <dt>{t.access}</dt>
              <dd>
                <strong>{s.whitelisted ? t.whitelist : t.open}</strong>
                <span className="nota">{s.whitelisted ? t.whitelistNote : t.openNote}</span>
              </dd>
            </div>
            {s.tags.length > 0 && (
              <div className="fact">
                <dt>{t.tags}</dt>
                <dd className="server__tags">
                  {s.tags.map((tag, i) => (
                    <span key={i} className="selo">
                      {tag}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </section>
        <div className="overview">
          <section className="card">
            <h3 className="card__title">{installed ? t.howTitle : t.missingTitle}</h3>
            <ul className="before">
              {(installed ? t.how : t.missing).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </div>
        <div className="page-links">
          <button className="botao-texto" onClick={() => void act('servers:openPage', 'site')}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> {t.site}
          </button>
        </div>
      </div>
    </article>
  )
}

export function ServersPanel(): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const chosen = useLauncher((s) => s.chosenServer)
  const setChosen = useLauncher((s) => s.setChosenServer)
  const t = useT().servers
  const [data, setData] = useState<ServerList | null>(null)
  const [busy, setBusy] = useState(true)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const search = useRef<HTMLInputElement>(null)

  const load = useCallback(
    async (refresh: boolean): Promise<void> => {
      setBusy(true)
      const next = await act('servers:list', refresh)
      if (next) setData(next)
      setBusy(false)
    },
    [act]
  )
  useEffect(() => void load(false), [load])

  // "/" or Ctrl+F go to the search, as in the ports
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'radio'
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'f' && e.ctrlKey)) {
        e.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const servers = data?.servers ?? []
  const playing = servers.filter((s) => s.players > 0)
  const shown = useMemo(() => {
    const q = norm(query.trim())
    return (filter === 'playing' ? playing : servers).filter((s) => !q || norm(`${s.name} ${s.description} ${s.tags.join(' ')}`).includes(q))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, filter])
  const current = servers.find((s) => s.id === chosen) ?? servers[0]
  const filters: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: t.filters.all, n: servers.length },
    { id: 'playing', label: t.filters.playing, n: playing.length }
  ]

  return (
    <section className="comando catalogo" aria-label={t.title}>
      <div className="indice">
        <div className="indice__topo">
          <label className="busca">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <input
              ref={search}
              type="search"
              className="busca__campo"
              placeholder={t.search}
              aria-label={t.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation()
                  setQuery('')
                }
              }}
            />
            <kbd className="busca__atalho" aria-hidden="true">
              /
            </kbd>
          </label>
          <button
            className="botao-texto botao-icone"
            onClick={() => void load(true)}
            disabled={busy}
            aria-label={busy ? t.refreshing : t.refresh}
            title={[t.refresh, data?.checkedAt ? t.updated(formatAgo(data.checkedAt)) : null].filter(Boolean).join('. ')}
          >
            <RefreshCw size={16} strokeWidth={2} className={busy ? 'girando' : undefined} aria-hidden="true" />
          </button>
        </div>
        <div className="filtros" role="radiogroup" aria-label={t.title}>
          {filters.map((f) => (
            <label key={f.id} className="filtro" data-ativo={filter === f.id || undefined}>
              <input type="radio" name="server-filter" checked={filter === f.id} onChange={() => setFilter(f.id)} />
              {f.label}
              <span className="filtro__n num">{f.n}</span>
            </label>
          ))}
        </div>
        <div role="radiogroup" aria-label={t.title} className="indice__lista">
          {shown.map((s) => (
            <ServerRow key={s.id} s={s} selected={s.id === current?.id} onSelect={() => setChosen(s.id)} />
          ))}
          {servers.length > 0 && shown.length === 0 && <p className="indice__vazio">{query.trim() ? t.noMatch(query.trim()) : t.nobody}</p>}
        </div>
      </div>
      {current ? (
        <div className="server">
          {data?.error && (
            <p className="aviso server__error" role="alert">
              {data.error}
            </p>
          )}
          <ServerPage key={current.id} s={current} installed={data?.installed ?? false} />
        </div>
      ) : (
        <div className="server__none" role="status">
          <p>{busy ? t.loading : (data?.error ?? t.empty)}</p>
          {!busy && (
            <button className="botao" onClick={() => void load(true)}>
              <RefreshCw size={16} strokeWidth={2} aria-hidden="true" /> {t.refresh}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
