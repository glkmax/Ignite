import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Play, RefreshCw, Search } from 'lucide-react'
import { formatAgo, formatNumber } from '@shared/format'
import type { GameServer, Multiplayer, MultiplayerId, ServerList } from '@shared/ipc'
import { norm } from '../lib/search'
import { useLauncher, useT } from '../store/launcher'

/*
 * Servers screen: the public servers of the multiplayer mods, with the same list and page as the ports.
 * The lists are asked for when the screen opens and by the refresh button, never in the background.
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

function ServerRow({ s, mod, selected, onSelect }: { s: GameServer; mod: string; selected: boolean; onSelect: () => void }): React.JSX.Element {
  const t = useT().servers
  const players = [formatNumber(s.players, 0), formatNumber(s.maxPlayers, 0)] as const
  const note = s.playersInReview ? t.inReview : isFull(s) ? t.full : s.access === 'whitelist' || s.access === 'password' ? t.accessName[s.access] : null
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
        <span className="provider__meta num" data-tom={s.players > 0 && !s.playersInReview ? 'ok' : undefined}>
          {note ? `${t.playersOf(...players)} · ${note}` : t.playersOn(...players)}
        </span>
        <span className="provider__meta">{s.official ? `${mod} · ${t.official}` : mod}</span>
      </span>
    </label>
  )
}

function ServerPage({ s, mod }: { s: GameServer; mod: Multiplayer }): React.JSX.Element {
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
            <p className="ficha__status">{s.official ? `${mod.name} · ${t.official}` : mod.name}</p>
            {s.description && <p className="ficha__descricao server__about">{s.description}</p>}
          </div>
          <div className="page-action">
            {mod.installed ? (
              <>
                <button className="cta" onClick={() => void act('servers:join', s.id)}>
                  <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" /> {mod.direct ? t.join : t.open(mod.name)}
                </button>
                {!mod.direct && <span className="nota">{t.openNote}</span>}
              </>
            ) : (
              <>
                <button className="cta" onClick={() => void act('servers:openPage', mod.id, 'download')}>
                  {t.download(mod.name)}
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
                {(s.playersInReview || isFull(s)) && <span className="nota">{s.playersInReview ? t.inReviewNote : t.full}</span>}
              </dd>
            </div>
            <div className="fact">
              <dt>{t.access}</dt>
              <dd>
                <strong>{t.accessName[s.access]}</strong>
                <span className="nota">{t.accessNote[s.access]}</span>
              </dd>
            </div>
            {s.version && (
              <div className="fact">
                <dt>{t.version}</dt>
                <dd>
                  <strong className="num">{s.version}</strong>
                </dd>
              </div>
            )}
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
            <h3 className="card__title">{mod.installed ? t.howTitle : t.missingTitle(mod.name)}</h3>
            <ul className="before">
              {[...(mod.installed ? [] : t.missing(mod.name)), ...t.how[mod.id]].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </div>
        <div className="page-links">
          <button className="botao-texto" onClick={() => void act('servers:openPage', mod.id, 'site')}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> {t.site(mod.name)}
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
  const [mod, setMod] = useState<MultiplayerId | 'all'>('all')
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

  const mods = data?.mods ?? []
  const all = data?.servers ?? []
  const servers = mod === 'all' ? all : all.filter((s) => s.mod === mod)
  const playing = servers.filter((s) => s.players > 0)
  const modName = (s: GameServer): string => mods.find((m) => m.id === s.mod)?.name ?? ''
  const shown = useMemo(() => {
    const q = norm(query.trim())
    return (filter === 'playing' ? playing : servers).filter((s) => !q || norm(`${s.name} ${s.description} ${s.tags.join(' ')} ${modName(s)}`).includes(q))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, filter, mod])
  const current = servers.find((s) => s.id === chosen) ?? servers[0]
  const currentMod = mods.find((m) => m.id === current?.mod)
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
        <select className="campo indice__mod" aria-label={t.mod} value={mod} onChange={(e) => setMod(e.target.value as MultiplayerId | 'all')}>
          <option value="all">{t.modOption(t.allMods, formatNumber(all.length, 0))}</option>
          {mods.map((m) => (
            <option key={m.id} value={m.id}>
              {t.modOption(m.name, formatNumber(all.filter((s) => s.mod === m.id).length, 0))}
            </option>
          ))}
        </select>
        <div role="radiogroup" aria-label={t.title} className="indice__lista">
          {shown.map((s) => (
            <ServerRow key={s.id} s={s} mod={modName(s)} selected={s.id === current?.id} onSelect={() => setChosen(s.id)} />
          ))}
          {all.length > 0 && servers.length === 0 && <p className="indice__vazio">{t.noneHere}</p>}
          {servers.length > 0 && shown.length === 0 && <p className="indice__vazio">{query.trim() ? t.noMatch(query.trim()) : t.nobody}</p>}
        </div>
      </div>
      {current && currentMod ? (
        <div className="server">
          {data?.error && (
            <p className="aviso server__error" role="alert">
              {data.error}
            </p>
          )}
          <ServerPage key={current.id} s={current} mod={currentMod} />
        </div>
      ) : (
        <div className="server__none" role="status">
          <p>{busy ? t.loading : (data?.error ?? (all.length ? t.noneHere : t.empty))}</p>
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
