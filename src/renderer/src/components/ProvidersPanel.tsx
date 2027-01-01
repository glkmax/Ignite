import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUp,
  ArrowUpCircle,
  Archive,
  Download,
  ExternalLink,
  FolderInput,
  FolderOpen,
  Languages,
  FileText,
  Save,
  Wand2,
  LoaderCircle,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { formatAgo, formatBytes, formatDate, formatDateTime, formatNumber } from '@shared/format'
import type { Messages } from '@shared/i18n'
import type {
  ConsoleProfile,
  GraphicsOption,
  GraphicsOverview,
  GraphicsSkip,
  LauncherState,
  ProviderInfo,
  ProvidersState,
  ProviderTask,
  ProviderVersion,
  ReleaseNote,
  SaveFrom,
  SavePoint,
  SaveSource,
  SaveCopy,
  SaveSummary,
  SavesOverview
} from '@shared/ipc'
import { splitPortuguese } from '../lib/markdown'
import { isOlder, newerSaveSource, offerKey, saveTime } from '../lib/saves'
import { norm } from '../lib/search'
import { useLauncher, useT } from '../store/launcher'
import { Markdown } from './Markdown'
import { PortIcon } from './PortIcon'
import { Tabular } from './Tabular'

/*
 * Ports screen (game ready): the list with every icon on the left, the page of the chosen port on the right.
 * The page has the one big action on top (Play or Install) and four tabs: overview, versions, saves, graphics.
 */

type T = Messages['providers']

function taskText(task: ProviderTask, t: T): string {
  // inteiro: cabe no CTA
  if (task.kind === 'download' && task.fraction !== null) return t.downloadingPct(Math.floor(task.fraction * 100))
  if (task.kind === 'remove' && task.fraction !== null) return t.removingPct(Math.floor(task.fraction * 100))
  return t.task[task.kind]
}

/** Linha de situação de um port no índice. */
function rowMeta(p: ProviderInfo, t: T): { text: string; tone?: 'novo' | 'erro' | 'ok' } {
  if (p.task) return { text: p.task.tag ? `${taskText(p.task, t)} · ${p.task.tag}` : taskText(p.task, t) }
  if (p.error) return { text: t.rowFailed, tone: 'erro' }
  if (p.installed && p.updateAvailable) return { text: t.rowUpdate(p.installed.tag, p.latestTag), tone: 'novo' }
  if (p.installed) return { text: t.installedTag(p.installed.tag), tone: 'ok' }
  if (p.releasesError) return { text: t.noReleasesAccess, tone: 'erro' }
  return { text: t.notInstalled }
}

function visibleVersions(p: ProviderInfo, showPrerelease: boolean): ProviderVersion[] {
  return p.versions.filter((v) => showPrerelease || !v.prerelease || v.tag === p.installed?.tag)
}

/** Versão escolhida na linha do tempo; se sumiu (filtro de pre-release), volta para a atualização, a instalada ou a mais nova. */
function useChosen(p: ProviderInfo, showPrerelease: boolean): [string, (tag: string) => void] {
  const stored = useLauncher((s) => s.chosenVersion[p.id])
  const setStored = useLauncher((s) => s.setChosenVersion)
  const versions = visibleVersions(p, showPrerelease)
  const fallback = (p.updateAvailable ? p.latestTag : null) ?? p.installed?.tag ?? p.latestTag ?? versions[0]?.tag ?? ''
  const chosen = stored && versions.some((v) => v.tag === stored) ? stored : fallback
  return [chosen, (tag) => setStored(p.id, tag)]
}

type Filtro = 'todos' | 'instalados' | 'atualizar'

// ---------------------------------------------------------------- índice

function ProviderRow({ p, selected }: { p: ProviderInfo; selected: boolean }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  const meta = rowMeta(p, t)
  const ref = useRef<HTMLLabelElement>(null)
  // o escolhido fica à vista quando a lista é longa
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <label ref={ref} className="provider" data-selecionado={selected || undefined}>
      <input type="radio" name="provider" className="provider__radio" checked={selected} onChange={() => void act('provider:select', p.id)} />
      <PortIcon p={p} size={44} />
      <span className="provider__texto">
        <span className="provider__linha">
          <span className="provider__nome">{p.name}</span>
          {(p.portwatch?.recommended || p.activity?.recommended) && (
            <span className="selo provider__selo" data-tom="ok" title={p.activity?.recommended ? t.actRecommendedTip : t.pwRecommendedTip}>
              {t.pwRecommended}
            </span>
          )}
          {p.devPick && (
            <span className="selo provider__selo" data-tom="novo" title={t.devPickTip}>
              {t.devPick}
            </span>
          )}
        </span>
        <span className="provider__meta" data-tom={meta.tone}>
          {p.task && <LoaderCircle size={12} strokeWidth={2} className="girando" aria-hidden="true" />}
          {meta.text}
        </span>
      </span>
      {p.updateAvailable && !p.task && (
        <span className="provider__update" aria-hidden="true">
          <ArrowUp size={16} strokeWidth={2.5} />
        </span>
      )}
      {p.task?.kind === 'download' && p.task.fraction !== null && (
        <span className="provider__barra" style={{ '--p': p.task.fraction } as React.CSSProperties} aria-hidden="true" />
      )}
    </label>
  )
}

/**
 * Liga a verificação automática de versões enquanto a tela de ports está à vista. Janela minimizada
 * (jogando) ou escondida desliga; ao voltar, o main verifica na hora se já passou do intervalo.
 */
function useAutoCheck(): void {
  useEffect(() => {
    const sync = (): void => void window.launcher.invoke('provider:watch', document.visibilityState === 'visible')
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      void window.launcher.invoke('provider:watch', false)
    }
  }, [])
}

interface Novidade {
  id: string
  name: string
  tag: string
}

/**
 * Versões novas que apareceram com a tela aberta (pela verificação automática ou pelo Verificar).
 * As que já existiam ao abrir a tela não viram aviso: o filtro Atualizar e a linha do port já mostram.
 */
function useNovidades(list: ProviderInfo[]): [Novidade[], () => void] {
  const seen = useRef<Record<string, string> | null>(null)
  const [novas, setNovas] = useState<Novidade[]>([])
  useEffect(() => {
    const first = seen.current === null
    const prev = seen.current ?? {}
    const next: Record<string, string> = {}
    const found: Novidade[] = []
    for (const p of list) {
      if (!p.installed || !p.latestTag) continue
      next[p.id] = p.latestTag
      if (!first && p.updateAvailable && prev[p.id] !== undefined && prev[p.id] !== p.latestTag) found.push({ id: p.id, name: p.name, tag: p.latestTag })
    }
    seen.current = next
    if (found.length) setNovas((old) => [...old.filter((o) => !found.some((f) => f.id === o.id)), ...found])
    // instalou ou atualizou: o aviso daquele port sai
    setNovas((old) => {
      const keep = old.filter((o) => list.find((p) => p.id === o.id)?.updateAvailable)
      return keep.length === old.length ? old : keep
    })
  }, [list])
  return [novas, () => setNovas([])]
}

function Indice({ state, current }: { state: LauncherState; current: ProviderInfo }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const { list, checking, lastCheckAt, autoCheckMs } = state.providers
  const [novas, limparNovas] = useNovidades(list)
  const t = useT().providers
  const minutos = Math.round(autoCheckMs / 60000)
  const verificarDica = t.checkHint(lastCheckAt ? formatAgo(lastCheckAt) : null, minutos)
  const [query, setQuery] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const busca = useRef<HTMLInputElement>(null)

  // "/" ou Ctrl+F vão para a busca (fora de campos de texto)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'radio' && e.target.type !== 'checkbox'
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'f' && e.ctrlKey)) {
        e.preventDefault()
        busca.current?.focus()
        busca.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const counts = {
    todos: list.length,
    instalados: list.filter((p) => p.installed).length,
    atualizar: list.filter((p) => p.installed && p.updateAvailable).length
  }
  const shown = useMemo(() => {
    const q = norm(query.trim())
    const ordered = [...list.filter((p) => p.installed), ...list.filter((p) => !p.installed)]
    return ordered.filter((p) => {
      if (filtro === 'instalados' && !p.installed) return false
      if (filtro === 'atualizar' && !(p.installed && p.updateAvailable)) return false
      return !q || norm(`${p.name} ${p.description} ${p.repo} ${p.id}`).includes(q)
    })
  }, [list, query, filtro])

  const filtros: { id: Filtro; label: string }[] = [
    { id: 'todos', label: t.filters.todos },
    { id: 'instalados', label: t.filters.instalados },
    { id: 'atualizar', label: t.filters.atualizar }
  ]

  return (
    <div className="indice">
      <div className="indice__topo">
      <label className="busca">
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        <input
          ref={busca}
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
        onClick={() => void act('provider:check')}
        disabled={checking}
        aria-label={checking ? t.checking : t.check}
        title={`${t.check}. ${verificarDica}`}
      >
        <RefreshCw size={16} strokeWidth={2} className={checking ? 'girando' : undefined} aria-hidden="true" />
      </button>
      </div>

      {novas.length > 0 && (
        <div className="novidade" role="status">
          <ArrowUpCircle size={16} strokeWidth={2} aria-hidden="true" />
          <span className="novidade__texto">
            {novas.length === 1 ? (
              <>
                {t.newRelease(novas[0].name).before}
                <strong>{novas[0].tag}</strong>
                {t.newRelease(novas[0].name).after}
              </>
            ) : (
              <>
                <strong className="num">{novas.length}</strong>
                {t.newManySuffix}
              </>
            )}
          </span>
          <button
            className="botao-texto"
            onClick={() => {
              if (novas.length === 1) void act('provider:select', novas[0].id)
              else setFiltro('atualizar')
              limparNovas()
            }}
          >
            {t.view}
          </button>
          <button className="botao-texto botao-icone" aria-label={t.dismiss} onClick={limparNovas}>
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="filtros" role="radiogroup" aria-label={t.show}>
        {filtros.map((f) => (
          <label key={f.id} className="filtro" data-ativo={filtro === f.id || undefined} data-destaque={(f.id === 'atualizar' && counts.atualizar > 0) || undefined}>
            <input type="radio" name="filtro" checked={filtro === f.id} onChange={() => setFiltro(f.id)} />
            {f.label}
            <span className="filtro__n num">{counts[f.id]}</span>
          </label>
        ))}
      </div>

      <div role="radiogroup" aria-label={t.title} className="indice__lista">
        {shown.map((p) => (
          <ProviderRow key={p.id} p={p} selected={p.id === current.id} />
        ))}
        {shown.length === 0 && (
          <p className="indice__vazio">
            {query ? t.noMatch(query.trim()) : filtro === 'atualizar' ? t.allUpToDate : t.noneInstalled}
          </p>
        )}
      </div>

    </div>
  )
}

// ---------------------------------------------------------------- ficha

/** Ação que apaga ou substitui algo: pede um segundo clique (some em 4 s), sem modal. */
function ConfirmButton({
  label,
  armedLabel,
  icon,
  onConfirm,
  disabled,
  title,
  onArm
}: {
  label: string
  armedLabel: string
  icon: React.ReactNode
  onConfirm: () => void
  disabled?: boolean
  title?: string
  /** called when armed (true) and when disarmed by click or timeout (false) */
  onArm?: (armed: boolean) => void
}): React.JSX.Element {
  const [armed, setArmed] = useState(false)
  const onArmRef = useRef(onArm)
  onArmRef.current = onArm
  useEffect(() => {
    onArmRef.current?.(armed)
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button
      className={label ? 'botao-texto' : 'botao-texto botao-icone'}
      data-perigo={armed || undefined}
      disabled={disabled}
      title={title}
      aria-label={label ? undefined : armed ? armedLabel : title}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        onConfirm()
      }}
    >
      {icon}
      {armed ? armedLabel : label}
    </button>
  )
}

/** Remover apaga a pasta do port (os saves viram uma cópia antes). */
function RemoveButton({ id }: { id: string }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  return (
    <ConfirmButton
      label={t.remove}
      armedLabel={t.removeArmed}
      icon={<Trash2 size={16} strokeWidth={2} aria-hidden="true" />}
      onConfirm={() => void act('provider:uninstall', id)}
    />
  )
}

/** Changelog das versões (sob demanda: não vem no estado). Recarrega quando o GitHub foi consultado de novo. */
function useNotes(p: ProviderInfo): Record<string, string> | null {
  const act = useLauncher((s) => s.act)
  const [notes, setNotes] = useState<{ id: string; map: Record<string, string> } | null>(null)
  const key = `${p.id}|${p.checkedAt ?? 0}|${p.versions.length}`
  useEffect(() => {
    let live = true
    void act('provider:notes', p.id).then((list?: ReleaseNote[]) => {
      if (live && list) setNotes({ id: p.id, map: Object.fromEntries(list.map((n) => [n.tag, n.notes])) })
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return notes && notes.id === p.id ? notes.map : null
}

/** Texto da versão, inteiro ou só o começo (`short`); release bilíngue mostra primeiro a parte em português (tela em pt-BR) ou o original. */
function Notas({ text, short = false }: { text: string | undefined; short?: boolean }): React.JSX.Element {
  const t = useT().providers
  const ptFirst = useLauncher((s) => s.state?.locale) === 'pt-BR'
  const [trocado, setTrocado] = useState(false)
  const original = ptFirst === trocado
  const split = useMemo(() => splitPortuguese(text ?? ''), [text])
  const shown = split.pt && !original ? split.pt : split.original || split.pt || ''

  if (text === undefined) return <p className="nota versao__sem">{t.loadingNotes}</p>
  if (!text.trim()) return <p className="nota versao__sem">{t.noNotes}</p>
  // whole notes are long: the button goes above them, not at the end
  const language = split.pt && split.original && (
    <button className="botao-texto botao-texto--colado link" onClick={() => setTrocado(!trocado)}>
      <Languages size={16} strokeWidth={2} aria-hidden="true" />
      {original ? t.inPortuguese : t.original}
    </button>
  )
  return (
    <div className="versao__notas">
      {!short && language}
      <div className="versao__texto" data-short={short || undefined}>
        <Markdown text={shown} />
      </div>
      {short && language}
    </div>
  )
}

function Badges({ v, p }: { v: ProviderVersion; p: ProviderInfo }): React.JSX.Element {
  const t = useT().providers
  return (
    <span className="selos">
      {v.tag === p.installed?.tag && <span className="selo" data-tom="on">{t.badgeInstalled}</span>}
      {v.tag === p.latestTag && <span className="selo" data-tom="novo">{t.badgeLatest}</span>}
      {v.prerelease && <span className="selo">{t.badgePrerelease}</span>}
      {v.size === null && <span className="selo" data-tom="erro">{t.badgeNoFile}</span>}
    </span>
  )
}

type Tab = 'overview' | 'versions' | 'saves' | 'graphics'

/** Tabs of the port page. The whole page scrolls, so each one takes the height it needs. */
function Sections({ p, state, tab, setTab, saves }: { p: ProviderInfo; state: ProvidersState; tab: Tab; setTab: (t: Tab) => void; saves: SavesData }): React.JSX.Element {
  const t = useT().providers
  const notes = useNotes(p)
  const count = visibleVersions(p, state.showPrerelease).length
  const current: Tab = (tab === 'saves' && !p.hasSaves) || (tab === 'graphics' && !p.hasGraphics) ? 'overview' : tab
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: t.overview },
    { id: 'versions', label: t.versions, count },
    ...(p.hasSaves ? [{ id: 'saves' as const, label: t.saves }] : []),
    ...(p.hasGraphics ? [{ id: 'graphics' as const, label: t.graphics }] : [])
  ]
  return (
    <section className="sections">
      <div className="sections__top">
        <div className="abas" role="tablist" aria-label={t.sectionsOf(p.name)}>
          {tabs.map((x) => (
            <button
              key={x.id}
              role="tab"
              id={`tab-${x.id}`}
              aria-selected={current === x.id}
              aria-controls="tab-panel"
              className="aba"
              onClick={() => setTab(x.id)}
            >
              {x.label}
              {x.count ? <span className="aba__count num">{x.count}</span> : null}
            </button>
          ))}
        </div>
        <OpenWith p={p} />
      </div>
      <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${current}`}>
        {current === 'overview' ? (
          <Overview p={p} state={state} notes={notes} saves={saves} setTab={setTab} />
        ) : current === 'versions' ? (
          <Versions p={p} showPrerelease={state.showPrerelease} notes={notes} />
        ) : current === 'saves' ? (
          <SavesView p={p} saves={saves} />
        ) : (
          <GraficosView p={p} />
        )}
      </div>
    </section>
  )
}

/** Way the Play button opens the port, for ports with more than one (their own launcher, Series X, Series S). */
function usePlayOption(p: ProviderInfo): number {
  const stored = useLauncher((s) => s.playOption[p.id]) ?? 0
  return stored < p.playOptions.length ? stored : 0
}

function OpenWith({ p }: { p: ProviderInfo }): React.JSX.Element | null {
  const setPlayOption = useLauncher((s) => s.setPlayOption)
  const chosen = usePlayOption(p)
  const t = useT().providers
  // a single way still shows when it has a name (the port's own launcher): it says what Play opens
  const named = p.playOptions.some((label) => label !== t.play)
  if (!p.installed || !named) return null
  return (
    <div className="open-with" role="radiogroup" aria-label={t.openWith}>
      <span className="nota" aria-hidden="true">
        {t.openWith}
      </span>
      {p.playOptions.map((label, i) => (
        <label key={label} className="open-with__option">
          <input type="radio" name="open-with" checked={i === chosen} onChange={() => setPlayOption(p.id, i)} />
          {label}
        </label>
      ))}
    </div>
  )
}

function Overview({
  p,
  state,
  notes,
  saves,
  setTab
}: {
  p: ProviderInfo
  state: ProvidersState
  notes: Record<string, string> | null
  saves: SavesData
  setTab: (t: Tab) => void
}): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  const tag = p.latestTag ?? p.installed?.tag ?? null
  const latest = p.versions.find((v) => v.tag === tag)
  const current = saves.ov?.current
  const savedAt = current ? saveTime(current) : null
  return (
    <>
      <Facts p={p} gpu={state.pcGpu} />
      <div className="overview">
        <section className="card">
          <div className="card__top">
            <h3 className="card__title">{tag ? t.whatsNew(tag) : t.versions}</h3>
            {tag && (
              <button className="botao-texto link" onClick={() => setTab('versions')}>
                {t.seeVersions}
              </button>
            )}
          </div>
          {tag ? <Notas text={notes ? (notes[tag] ?? '') : undefined} short /> : <NoVersions p={p} />}
        </section>
        {p.installed ? (
          (p.hasSaves || p.hasGraphics || p.optiscaler) && (
            <section className="card summary">
              {p.hasSaves && (
                <div className="summary__row">
                  <div>
                    <strong>{t.saves}</strong>
                    <p className="nota">
                      {current ? [t.files(current.files), savedAt ? t.savedOn(formatDateTime(savedAt)) : null].filter(Boolean).join(', ') : t.noSavesYet}
                    </p>
                  </div>
                  <button className="botao-texto link" onClick={() => setTab('saves')}>
                    {t.seeSaves}
                  </button>
                </div>
              )}
              {p.hasGraphics && (
                <div className="summary__row">
                  <div>
                    <strong>{t.graphics}</strong>
                    <p className="nota">{t.graphicsRow}</p>
                  </div>
                  <button className="botao-texto link" onClick={() => setTab('graphics')}>
                    {t.adjust}
                  </button>
                </div>
              )}
              <OptiScalerRow p={p} />
            </section>
          )
        ) : (
          <section className="card">
            <h3 className="card__title">{t.beforeInstall}</h3>
            <ul className="before">
              {latest?.size ? <li>{t.downloadOf(formatBytes(latest.size))}</li> : null}
              <li title={state.portsDir}>{t.goesTo(state.portsDir)}</li>
              {p.hasSaves && <li>{t.importAfterInstall}</li>}
            </ul>
          </section>
        )}
      </div>
      <div className="page-links">
        <button className="botao-texto" onClick={() => void act('provider:openPage', p.id, null)} title={t.openOn(p.repo, p.site)}>
          <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> {t.pageLink(p.site)}
        </button>
        {p.portwatch && state.portwatchUrl && (
          <button className="botao-texto" onClick={() => void act('shell:openLink', state.portwatchUrl!)} title={t.pwOpenTip}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> {t.pwOpen}
          </button>
        )}
        {p.activity && !p.portwatch?.fps && (
          <button className="botao-texto" onClick={() => void act('shell:openLink', p.activity!.url)} title={t.actOpenTip}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> actiVIty
          </button>
        )}
        {p.installed && !p.task && (
          <>
            <button className="botao-texto" onClick={() => void act('provider:openFolder', p.id)}>
              <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.openFolder}
            </button>
            <RemoveButton id={p.id} />
          </>
        )}
      </div>
    </>
  )
}

function NoVersions({ p }: { p: ProviderInfo }): React.JSX.Element {
  const t = useT().providers
  return (
    <p className="versoes__vazio">
      {p.fetching ? (
        <>
          <LoaderCircle size={14} strokeWidth={2} className="girando" aria-hidden="true" /> {t.fetchingVersions(p.site)}
        </>
      ) : p.releasesError ? (
        t.versionsUnavailable
      ) : (
        t.noReleases
      )}
    </p>
  )
}

/** Every version on the left; what changed in the chosen one, and the button to go to it, on the right. */
function Versions({ p, showPrerelease, notes }: { p: ProviderInfo; showPrerelease: boolean; notes: Record<string, string> | null }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  const versions = visibleVersions(p, showPrerelease)
  const [chosen, setChosen] = useChosen(p, showPrerelease)
  const v = versions.find((x) => x.tag === chosen)
  const newer = p.installed ? versions.filter((x) => x.publishedAt > p.installed!.publishedAt).length : 0
  return (
    <div className="versions">
      <div className="versions__side">
        {newer > 0 && <p className="nota versions__newer">{t.newSince(newer, p.installed!.tag)}</p>}
        {versions.length > 0 && (
          <div className="versions__list" role="radiogroup" aria-label={t.versionOf(p.name)}>
            {versions.map((x) => (
              <label key={x.tag} className="versao" data-nova={(p.installed && x.publishedAt > p.installed.publishedAt) || undefined}>
                <input type="radio" name="version" checked={x.tag === chosen} onChange={() => setChosen(x.tag)} />
                <span className="versao__texto-linha">
                  <span className="versao__tag">{x.tag}</span>
                  <Badges v={x} p={p} />
                </span>
                <span className="nota versao__quando">{formatDate(x.publishedAt)}</span>
              </label>
            ))}
          </div>
        )}
        <label className="caixa">
          <input type="checkbox" checked={showPrerelease} onChange={(e) => void act('provider:setPrerelease', e.target.checked)} />
          {t.showPrereleases}
        </label>
      </div>
      <section className="card version-notes">
        {v ? (
          <>
            <h3 className="card__title">{t.whatsNew(v.tag)}</h3>
            <p className="nota">{[v.name !== v.tag ? v.name : null, formatDate(v.publishedAt), v.size ? formatBytes(v.size) : null].filter(Boolean).join(' · ')}</p>
            <VersionAction p={p} v={v} />
            <Notas text={notes ? (notes[v.tag] ?? '') : undefined} />
          </>
        ) : (
          <NoVersions p={p} />
        )}
      </section>
    </div>
  )
}

/** Goes to the chosen version: update, roll back, or install that one. Nothing when it is the installed one. */
function VersionAction({ p, v }: { p: ProviderInfo; v: ProviderVersion }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  if (p.task || v.size === null || v.tag === p.installed?.tag) return null
  const label = !p.installed ? t.installVersion(v.tag) : v.publishedAt > p.installed.publishedAt ? t.updateTo(v.tag) : t.rollbackTo(v.tag)
  return (
    <button className="botao version-notes__action" onClick={() => void act('provider:install', p.id, v.tag)}>
      {label}
    </button>
  )
}

// ---------------------------------------------------------------- saves

function resumo(s: { files: number; size: number }, t: T): string {
  return `${t.files(s.files)} · ${formatBytes(s.size)}`
}

/** Most recent save mission, game completion and when the game saved: "Don sumiu · 19,80% do jogo · salvamento automático · salvo em 11 dez 2026 às 18:32". */
function SavePointLine({ point, className, t }: { point: SavePoint | null; className: string; t: T }): React.JSX.Element | null {
  if (!point) return null
  const extra = [
    point.progress !== null ? t.progressDone(formatNumber(point.progress, 2)) : null,
    point.auto ? t.autosave : null,
    point.savedAt ? t.savedOn(formatDateTime(point.savedAt)) : null
  ].filter(Boolean)
  return (
    <span className={className} title={t.pointHint}>
      <span className="point__mission">{point.title}</span>
      {extra.length > 0 && <span className="point__when"> · {extra.join(' · ')}</span>}
    </span>
  )
}

type SavesData = { ov: SavesOverview | null; refresh: () => void; loading: boolean; error: string | null }

/**
 * Saves overview, read when the port is opened (for the newer-save offer and the Saves tab). Reloads when the
 * installed version changes, after an action, and when the window becomes visible again or gets focus: the
 * game runs detached, so Ignite can't tell when it exits, but the player comes back to the window (minimized
 * on Play) and should see what the game just saved. A quiet read: it never clears or sets the action error.
 */
function useSaves(p: ProviderInfo): SavesData {
  const [data, setData] = useState<SavesOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [n, setN] = useState(0)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const reload = (): void => {
      if (document.visibilityState === 'visible') setN((x) => x + 1)
    }
    document.addEventListener('visibilitychange', reload)
    window.addEventListener('focus', reload)
    return () => {
      document.removeEventListener('visibilitychange', reload)
      window.removeEventListener('focus', reload)
    }
  }, [])
  const key = `${p.id}|${p.hasSaves}|${p.installed?.tag ?? ''}|${p.task?.kind ?? ''}|${n}`
  useEffect(() => {
    if (!p.hasSaves) return
    let live = true
    setLoading(true)
    void window.launcher.invoke('saves:overview', p.id).then((r) => {
      if (!live) return
      if (r.ok) {
        setData(r.data)
        setError(null)
      } else setError(r.error)
      setLoading(false)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { ov: data, refresh: () => setN((x) => x + 1), loading, error }
}

/** Offers turned down with "Not now" or already brought, for this session (see offerKey). */
const settledOffers = new Set<string>()

/**
 * On opening a port: another installed port has a more recent save (or this one has none). Asks in the
 * ficha, above the tabs; one click imports it (the saves here become a backup first, as in the Saves tab).
 */
function NewerSaveOffer({ p, saves }: { p: ProviderInfo; saves: SavesData }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  const [, setSettled] = useState(0)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  useEffect(() => {
    if (!done) return
    const id = setTimeout(() => setDone(null), 6000)
    return () => clearTimeout(id)
  }, [done])

  const ov = saves.ov
  const src = p.installed && ov && p.task === null ? newerSaveSource(ov) : null
  const key = src && ov ? offerKey(p.id, src, ov.current) : null
  if (!src || !ov || !key || settledOffers.has(key)) {
    return done ? (
      <p className="save-novo__feito nota" role="status">
        {done}
      </p>
    ) : null
  }
  const here = ov.current ? saveTime(ov.current) : null
  const name = `${src.portName} ${src.tag ?? ''}`.trim()
  const settle = (): void => {
    settledOffers.add(key)
    setSettled((x) => x + 1)
  }

  const bring = async (): Promise<void> => {
    setBusy(true)
    const r = await act('saves:restore', p.id, { port: src.portId })
    setBusy(false)
    // undefined = failed (the error shows in the ficha); null = imported, nothing here to back up
    if (r !== undefined) {
      setDone(t.savesImported(name, p.name, Boolean(r)))
      settle()
    }
    saves.refresh()
  }
  return (
    <section className="save-novo" aria-label={t.newerSaveLabel(src.portName)}>
      <span className="save-novo__ponto" aria-hidden="true" />
      <div className="save-novo__texto">
        <p className="save-novo__titulo">{t.newerSaveTitle(src.portName, src.tag, p.name)}</p>
        <p className="nota save-novo__meta">
          {src.point ? (
            <SavePointLine point={src.point} className="save-novo__point" t={t} />
          ) : (
            src.modifiedAt !== null && <span>{t.modifiedAgo(formatAgo(src.modifiedAt))}</span>
          )}
          <span className="save-novo__aqui">{'\u00a0· '}{here !== null ? t.newerSaveHere(formatDateTime(here)) : t.newerSaveHereNone}</span>
        </p>
      </div>
      <div className="save-novo__acoes">
        <button className="botao" onClick={() => void bring()} disabled={busy} title={t.newerSaveHint(p.name)}>
          {busy ? (
            <LoaderCircle size={16} strokeWidth={2} className="girando" aria-hidden="true" />
          ) : (
            <ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />
          )}
          {busy ? t.bringingNewer : t.bringNewer}
        </button>
        <button className="botao-texto botao-icone" disabled={busy} onClick={settle} title={t.notNow} aria-label={t.notNow}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

/**
 * Aba Saves: os saves de agora (abrir a pasta, guardar cópia) e de onde trazer outros: os atuais de
 * outro port ou uma cópia guardada (de qualquer port e versão). Trazer guarda os atuais antes.
 */
function SavesView({ p, saves }: { p: ProviderInfo; saves: SavesData }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const { ov, refresh, loading, error } = saves
  // opening the tab reads the folder again, as it did when the tab owned the read
  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const t = useT().providers
  const [aviso, setAviso] = useState<string | null>(null)
  const pode = p.installed !== null && p.task === null
  // older-save warning: shown while that source's Import button is armed
  const [olderWarning, setOlderWarning] = useState<{ key: string; text: string } | null>(null)

  const trazer = async (from: SaveFrom, nome: string): Promise<void> => {
    setAviso(null)
    const r = await act('saves:restore', p.id, from)
    // undefined = falhou (o erro aparece na ficha); null = trouxe, e não havia saves aqui para guardar
    if (r !== undefined) setAviso(t.savesImported(nome, p.name, Boolean(r)))
    refresh()
  }
  const daPasta = async (): Promise<void> => {
    setAviso(null)
    const r = await act('saves:importFolder', p.id)
    if (r) setAviso(t.savesImported(r.from, p.name, Boolean(r.saved)))
    refresh()
  }
  const guardar = async (): Promise<void> => {
    setAviso(null)
    const c = await act('saves:backup', p.id)
    if (c) setAviso(t.backupSaved(p.name, c.tag))
    refresh()
  }

  if (!ov) return <p className="versoes__vazio nota">{error ?? t.readingSaves}</p>
  const vazio = ov.others.length === 0 && ov.copies.length === 0
  // ports and backups together, from the most recently made save to the oldest (undated last)
  type Source = { kind: 'port'; s: SaveSource; key: string } | { kind: 'copy'; s: SaveCopy; key: string }
  const sources: Source[] = [
    ...ov.others.map((s): Source => ({ kind: 'port', s, key: `port-${s.portId}` })),
    ...ov.copies.map((s): Source => ({ kind: 'copy', s, key: s.key }))
  ].sort((a, b) => {
    const ta = saveTime(a.s) ?? 0
    const tb = saveTime(b.s) ?? 0
    if (ta !== tb) return tb - ta
    // same save: the port before backups; among backups, the latest stored first
    if (a.kind !== b.kind) return a.kind === 'port' ? -1 : 1
    return a.kind === 'copy' && b.kind === 'copy' ? b.s.createdAt - a.s.createdAt : 0
  })
  const current = p.installed ? ov.current : null
  const armFor = (key: string, from: SaveSummary) => (armed: boolean): void => {
    if (armed && current && isOlder(from, current)) {
      const when = (x: SaveSummary): string => formatDateTime(saveTime(x) ?? 0)
      setOlderWarning({ key, text: t.olderWarning(when(from), when(current)) })
    } else setOlderWarning((prev) => (prev?.key === key ? null : prev))
  }
  return (
    <div className="saves">
      <p className="saves__aviso" role="status">
        {aviso}
      </p>
      <section className="card saves__atual">
        <div className="saves__texto">
          <p className="saves__titulo">
            {!p.installed ? t.installToUseSaves(p.name) : ov.current ? t.savesOf(p.name, p.installed.tag) : t.noSavesYet}
          </p>
          {p.installed && ov.current?.point?.progress != null && (
            <p className="saves__progress">
              <strong className="num">{formatNumber(ov.current.point.progress, 0)}%</strong> {t.gameDone}
            </p>
          )}
          {p.installed && ov.current?.point && <SavePointLine point={ov.current.point} className="saves__point" t={t} />}
          <p className="nota saves__meta" title={ov.path ?? undefined}>
            {p.installed && ov.current
              ? `${resumo(ov.current, t)}${ov.current.modifiedAt ? ` · ${t.modifiedAgo(formatAgo(ov.current.modifiedAt))}` : ''}`
              : p.installed
                ? t.emptyFolder
                : t.importAfterInstall}
            {ov.path && <span className="saves__caminho"> · {ov.path.replaceAll('/', '\\')}</span>}
          </p>
        </div>
        <div className="saves__acoes">
          {p.installed && (
            <button className="botao-texto" onClick={() => void act('saves:open', p.id).then(refresh)}>
              <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.openFolder}
            </button>
          )}
          {/* só há o que guardar quando há save */}
          {ov.current && pode && (
            <button className="botao-texto" onClick={() => void guardar()}>
              <Archive size={16} strokeWidth={2} aria-hidden="true" /> {t.backUp}
            </button>
          )}
          <button className="botao-texto saves__refresh" onClick={refresh} disabled={loading} title={t.refreshSavesHint}>
            <RefreshCw size={16} strokeWidth={2} className={loading ? 'girando' : undefined} aria-hidden="true" /> {t.refreshSaves}
          </button>
        </div>
      </section>

      <section className="card saves__from">
      <div className="saves__topo">
        <h3 className="card__title">{t.importInto(p.name)}</h3>
        <div className="saves__acoes">
          {/* port instalado fora do launcher: escolhe a pasta dele e o launcher acha data952987A\saves */}
          <button className="botao-texto" disabled={!pode} onClick={() => void daPasta()} title={t.fromFolderHint}>
            <FolderInput size={16} strokeWidth={2} aria-hidden="true" /> {t.fromFolder}
          </button>
          <button className="botao-texto" onClick={() => void act('saves:openCopies')}>
            <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.copies}
          </button>
        </div>
      </div>
      <p className="saves__warning nota" role="alert">
        {olderWarning?.text}
      </p>
      {vazio ? (
        <p className="versoes__vazio nota">
          {t.noSources}
        </p>
      ) : (
        <ul className="origens" aria-label={t.sourcesFor(p.name)}>
          {sources.map((o) => {
            const older = isOlder(o.s, current)
            const olderBadge = older && (
              <span className="selo" data-tom="erro" title={t.olderHint}>
                {t.older}
              </span>
            )
            return o.kind === 'port' ? (
              <li key={o.key} className="origem" data-older={older || undefined}>
                <span className="origem__texto">
                  <span className="origem__nome">
                    {o.s.portName} <span className="origem__tag">{o.s.tag}</span> <span className="selo" data-tom="on">{t.current}</span>
                    {olderBadge}
                  </span>
                  <SavePointLine point={o.s.point} className="origem__point" t={t} />
                  <span className="nota origem__meta">
                    {o.s.modifiedAt ? `${t.modifiedAgo(formatAgo(o.s.modifiedAt))} · ` : ''}
                    {resumo(o.s, t)}
                  </span>
                </span>
                <ConfirmButton
                  label={t.bring}
                  armedLabel={older ? t.confirmOlder : t.confirm}
                  title={t.replaceWithPort(p.name, o.s.portName)}
                  icon={<ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />}
                  disabled={!pode}
                  onArm={armFor(o.key, o.s)}
                  onConfirm={() => void trazer({ port: o.s.portId }, `${o.s.portName} ${o.s.tag ?? ''}`.trim())}
                />
                {/* room of the bin the copies have: every "Bring" stays in one column */}
                <span className="origem__vazio" aria-hidden="true" />
              </li>
            ) : (
              <li key={o.key} className="origem" data-deste={o.s.portId === p.id || undefined} data-older={older || undefined}>
                <span className="origem__texto">
                  <span className="origem__nome">
                    {o.s.portName} {o.s.tag && <span className="origem__tag">{o.s.tag}</span>}
                    {olderBadge}
                  </span>
                  <SavePointLine point={o.s.point} className="origem__point" t={t} />
                  <span className="nota origem__meta">
                    {formatAgo(o.s.createdAt)} · {o.s.note} · {resumo(o.s, t)}
                  </span>
                </span>
                <ConfirmButton
                  label={t.bring}
                  armedLabel={older ? t.confirmOlder : t.confirm}
                  title={t.replaceWithCopy(p.name)}
                  icon={<ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />}
                  disabled={!pode}
                  onArm={armFor(o.key, o.s)}
                  onConfirm={() => void trazer({ copy: o.s.key }, `${o.s.portName} ${o.s.tag ?? ''}`.trim())}
                />
                <ConfirmButton
                  label=""
                  armedLabel={t.deleteArmed}
                  title={t.deleteCopy}
                  icon={<Trash2 size={16} strokeWidth={2} aria-hidden="true" />}
                  onConfirm={() => void act('saves:deleteCopy', o.s.key).then(refresh)}
                />
              </li>
            )
          })}
        </ul>
      )}
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- gráficos

function useGraphics(p: ProviderInfo, profileAt: number | null): [GraphicsOverview | null, (o?: GraphicsOverview) => void] {
  const act = useLauncher((s) => s.act)
  const [data, setData] = useState<GraphicsOverview | null>(null)
  const [n, setN] = useState(0)
  const key = `${p.id}|${p.installed?.tag ?? ''}|${p.task?.kind ?? ''}|${profileAt ?? ''}|${n}`
  useEffect(() => {
    let live = true
    void act('graphics:overview', p.id).then((o) => {
      if (live && o) setData(o)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [data, (o) => (o ? setData(o) : setN((x) => x + 1))]
}

function skipText(s: GraphicsSkip, t: T, port: string): string {
  const why =
    s.reason === 'missing'
      ? t.skipMissing
      : s.reason === 'launcher'
        ? t.skipLauncher(port)
        : s.reason === 'optiscaler'
          ? t.skipOptiscaler
          : t.skipValue
  return `${s.label ?? s.key} = ${s.value} (${why})`
}

/** Valores que o port lista para a opção; o de agora entra mesmo se o port não o lista (arquivo mexido à mão). */
function choicesOf(o: GraphicsOption): string[] {
  const list = [...o.values]
  if (o.range && o.range.max - o.range.min <= 200) for (let i = o.range.min; i <= o.range.max; i++) list.push(String(i))
  const cur = o.value || 'default'
  if (cur !== 'default' && !list.some((v) => v.toLowerCase() === cur.toLowerCase())) list.unshift(cur)
  return list
}

/** Opção que o port só deixa desligar ou ligar: vira interruptor. */
function isSwitch(o: GraphicsOption): boolean {
  const v = o.values.map((x) => x.toLowerCase()).sort()
  return !o.range && v.length === 2 && v[0] === 'off' && v[1] === 'on'
}

/**
 * Interruptor de uma opção off/on. Três estados, como no arquivo: ligado, desligado ou o padrão do port
 * (o launcher não sabe qual é: mostra "Padrão do port" com o interruptor apagado). Tocar liga ou desliga;
 * "Padrão" volta ao do port.
 */
function InterruptorGrafico({ o, disabled, onSet }: { o: GraphicsOption; disabled: boolean; onSet: (key: string, value: string) => void }): React.JSX.Element {
  const t = useT().providers
  const cur = (o.value || 'default').toLowerCase()
  const on = cur === 'on'
  const text = (v: 'on' | 'off'): string => o.values.find((x) => x.toLowerCase() === v) ?? v
  return (
    <span className="grafico__valor grafico__interruptor">
      {cur !== 'default' && (
        <button className="botao-texto grafico__padrao" disabled={disabled} title={t.backToDefaultHint(o.label)} onClick={() => onSet(o.key, 'default')}>
          <RotateCcw size={14} strokeWidth={2} aria-hidden="true" /> {t.backToDefault}
        </button>
      )}
      <span className="grafico__estado nota" aria-hidden="true">
        {cur === 'default' ? t.portDefault : on ? t.switchOn : t.switchOff}
      </span>
      <button
        id={`grafico-${o.key}`}
        role="switch"
        aria-checked={on}
        aria-label={`${o.label}: ${cur === 'default' ? t.portDefault : on ? t.switchOn : t.switchOff}`}
        className="interruptor"
        data-padrao={cur === 'default' || undefined}
        disabled={disabled}
        onClick={() => onSet(o.key, text(on ? 'off' : 'on'))}
      >
        <span className="interruptor__bola" aria-hidden="true" />
      </button>
    </span>
  )
}

function OpcaoGrafica({
  o,
  port,
  disabled,
  onSet
}: {
  o: GraphicsOption
  port: string
  disabled: boolean
  onSet: (key: string, value: string) => void
}): React.JSX.Element {
  const t = useT().providers
  const id = `grafico-${o.key}`
  // do launcher do port (Clancy Launcher) sem uso agora, ou sem nada para escolher: só o valor
  const origem = o.launcher ? <span className="grafico__origem nota">{t.inPortLauncher(port)}</span> : null
  if (o.launcher && (!o.value || o.values.length === 0)) {
    return (
      <li className="grafico" data-launcher="">
        <span className="grafico__nome" title={o.about || undefined}>
          {o.label}
          <span className="grafico__chave nota">{o.key}</span>
        </span>
        <span className="grafico__valor grafico__fixo" id={id}>
          <span className={o.value ? undefined : 'nota'}>{o.value || t.notInUse}</span>
          {origem}
        </span>
      </li>
    )
  }
  if (isSwitch(o)) {
    return (
      <li className="grafico">
        <label className="grafico__nome" htmlFor={id} title={o.about || undefined}>
          {o.label}
          <span className="grafico__chave nota">{o.key}</span>
          {origem}
        </label>
        <InterruptorGrafico o={o} disabled={disabled} onSet={onSet} />
      </li>
    )
  }
  const cur = o.value || 'default'
  const choices = choicesOf(o)
  const match = choices.find((v) => v.toLowerCase() === cur.toLowerCase()) ?? 'default'
  return (
    <li className="grafico">
      <label className="grafico__nome" htmlFor={id} title={o.about || undefined}>
        {o.label}
        <span className="grafico__chave nota">{o.key}</span>
        {origem}
      </label>
      <select id={id} className="campo grafico__valor" value={match} disabled={disabled} onChange={(e) => onSet(o.key, e.target.value)}>
        <option value="default" data-padrao="">
          {t.portDefault}
        </option>
        <hr />
        {choices.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </li>
  )
}

/**
 * Aba Gráficos: as opções do settings.ini do port (o próprio arquivo diz quais são e que valores aceitam)
 * e o perfil global, que leva as configurações de um port para os outros: cada port recebe só o que tem.
 */
function GraficosView({ p }: { p: ProviderInfo }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const profile = useLauncher((s) => s.state?.providers.graphicsProfile ?? null)
  const auto = useLauncher((s) => s.state?.providers.graphicsAuto ?? false)
  const [ov, refresh] = useGraphics(p, profile?.savedAt ?? null)
  const t = useT().providers
  const [aviso, setAviso] = useState<string | null>(null)
  const [deFora, setDeFora] = useState<GraphicsSkip[]>([])
  const pode = p.installed !== null && p.task === null && ov?.exists === true

  const trocar = async (key: string, value: string): Promise<void> => {
    setAviso(null)
    setDeFora([])
    const o = await act('graphics:set', p.id, key, value)
    if (o) refresh(o)
  }
  const guardar = async (): Promise<void> => {
    setDeFora([])
    const r = await act('graphics:saveProfile', p.id)
    if (r) setAviso(t.profileSaved(p.name, r.count))
  }
  const aplicar = async (): Promise<void> => {
    const r = await act('graphics:applyProfile', p.id)
    if (r) {
      setAviso(t.profileApplied(p.name, r.changed))
      setDeFora(r.skipped)
    }
    refresh()
  }

  if (!ov) return <p className="versoes__vazio nota">{t.readingGraphics}</p>
  const picture = ov.options.filter((o) => o.section === 'picture')
  const untested = ov.options.filter((o) => o.section === 'untested')
  // antes de aplicar: o que ficaria de fora neste port; depois: o que ficou
  const skipped = deFora.length ? deFora : (ov.profile?.skipped ?? [])
  const mudancas = ov.profile?.changes ?? 0
  return (
    <div className="graficos">
      <section className="card graphics-profile">
      <div className="graphics-profile__top">
        <div className="saves__texto">
          <p className="saves__titulo">{t.graphicsProfile}</p>
          <p className="nota saves__meta">{profile ? t.profileFrom(profile.fromName, profile.count, formatAgo(profile.savedAt)) : t.noProfile}</p>
        </div>
        <div className="saves__acoes">
          {profile ? (
            <ConfirmButton
              label={t.saveProfile}
              armedLabel={t.confirm}
              title={t.replaceProfileHint(profile.fromName)}
              icon={<Save size={16} strokeWidth={2} aria-hidden="true" />}
              disabled={!pode}
              onConfirm={() => void guardar()}
            />
          ) : (
            <button className="botao-texto" disabled={!pode} onClick={() => void guardar()}>
              <Save size={16} strokeWidth={2} aria-hidden="true" /> {t.saveProfile}
            </button>
          )}
          {profile && (
            <button className="botao-texto" disabled={!pode || mudancas === 0} onClick={() => void aplicar()}>
              <Wand2 size={16} strokeWidth={2} aria-hidden="true" /> {pode && mudancas === 0 ? t.matchesProfile : t.applyProfile(mudancas)}
            </button>
          )}
        </div>
      </div>
      {profile && (
        <label className="caixa graficos__auto">
          <input type="checkbox" checked={auto} onChange={(e) => void act('graphics:setAuto', e.target.checked)} />
          {t.autoApply}
        </label>
      )}

      <p className="saves__aviso nota" role="status">
        {aviso}
      </p>
      {profile && pode && skipped.length > 0 && (
        <p className="nota graficos__fora">
          {t.leftOut(p.name)} {skipped.map((s) => skipText(s, t, p.name)).join(' · ')}
        </p>
      )}
      {pode && auto && profile && <p className="nota graficos__fora">{t.autoNote(p.name)}</p>}
      {pode && ov.rewrittenOnPlay && !auto && <p className="nota graficos__fora">{t.rewrittenOnPlay(p.name)}</p>}

      </section>
      <section className="card">
      <div className="saves__topo">
        <h3 className="card__title">{t.optionsOf(p.name)}</h3>
        <div className="saves__acoes">
          {ov.exists && (
            <button className="botao-texto" onClick={() => void act('graphics:openFile', p.id)} title={ov.path.replaceAll('/', '\\')}>
              <FileText size={16} strokeWidth={2} aria-hidden="true" /> {t.openSettingsFile}
            </button>
          )}
        </div>
      </div>
      {!p.installed ? (
        <p className="versoes__vazio nota">{t.installToUseGraphics(p.name)}</p>
      ) : !ov.exists ? (
        <p className="versoes__vazio nota">{t.graphicsNotCreatedYet(p.name)}</p>
      ) : ov.options.length === 0 ? (
        <p className="versoes__vazio nota">{t.noGraphicsOptions(p.name)}</p>
      ) : (
        <div className="graficos__lista">
          {picture.length > 0 && (
            <>
              <h4 className="rotulo graficos__grupo">{t.pictureOptions}</h4>
              <ul className="graficos__opcoes">
                {picture.map((o) => (
                  <OpcaoGrafica key={o.key} o={o} port={p.name} disabled={!pode} onSet={(k, v) => void trocar(k, v)} />
                ))}
              </ul>
            </>
          )}
          {untested.length > 0 && (
            <details className="graficos__mais">
              <summary className="rotulo graficos__grupo">{t.untestedOptions(untested.length)}</summary>
              <ul className="graficos__opcoes">
                {untested.map((o) => (
                  <OpcaoGrafica key={o.key} o={o} port={p.name} disabled={!pode} onSet={(k, v) => void trocar(k, v)} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      </section>
    </div>
  )
}

/** The one big button of the page (Play, Install or the progress of what is running) and what goes under it. */
function MainAction({ p, showPrerelease }: { p: ProviderInfo; showPrerelease: boolean }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [chosen] = useChosen(p, showPrerelease)
  const option = usePlayOption(p)
  const t = useT().providers
  if (p.task)
    return (
      <div className="page-action">
        <button className="cta" disabled aria-busy="true" style={{ '--p': p.task.fraction ?? 0 } as React.CSSProperties}>
          <span className="num">
            <Tabular text={taskText(p.task, t)} />
          </span>
        </button>
        {p.task.kind === 'download' && (
          <button className="botao-texto" onClick={() => void act('provider:cancel', p.id)}>
            {t.cancel}
          </button>
        )}
      </div>
    )
  if (p.installed)
    return (
      <div className="page-action">
        <button className="cta" onClick={() => void act('game:play', option)}>
          <Play size={20} strokeWidth={2} fill="currentColor" aria-hidden="true" /> {t.play}
        </button>
        {p.updateAvailable && p.latestTag && (
          <button className="botao" onClick={() => void act('provider:install', p.id, p.latestTag)}>
            {t.updateTo(p.latestTag)}
          </button>
        )}
      </div>
    )
  const v = visibleVersions(p, showPrerelease).find((x) => x.tag === chosen)
  return (
    <div className="page-action">
      <button className="cta" disabled={!v || v.size === null} onClick={() => void act('provider:install', p.id, chosen || null)}>
        <Download size={20} strokeWidth={2} aria-hidden="true" /> {t.install}
      </button>
      {v?.size ? (
        <span className="nota">
          {v.tag} · {formatBytes(v.size)}
        </span>
      ) : null}
    </div>
  )
}

interface Fact {
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  /** 0..100: draws a bar under the value */
  bar?: number
  tip?: string
}

/**
 * How the port does on this PC: PortWatch tests with this graphics card and, when there are none, the
 * actiVIty estimate (rank, estimated FPS and which console profile to play on). Then the version.
 */
function Facts({ p, gpu }: { p: ProviderInfo; gpu: string | null }): React.JSX.Element {
  const t = useT().providers
  const pw = p.portwatch
  const a = pw?.fps ? null : p.activity
  const e = a?.estimate
  const fps = (v: number): string => formatNumber(v, v < 10 ? 1 : 0)
  const profile = (c: ConsoleProfile): string => (c === 'series-x' ? 'Series X' : 'Series S')
  const facts: Fact[] = []
  if (pw && (pw.fps || !e))
    facts.push({
      label: t.pwOnYourPc(gpu),
      value: pw.fps ? t.pwFps(fps(pw.fps.avg)) : '—',
      sub: [pw.fps ? t.pwFpsWhere(pw.fps.reports, pw.fps.sameCpu, pw.fps.ram) : t.pwNoFps, pw.fpsRt ? t.pwFpsRt(fps(pw.fpsRt.avg)) : null].filter(Boolean).join(' · ')
    })
  else if (a && (e || a.missing))
    facts.push({
      label: t.pwOnYourPc(e?.gpu ?? gpu),
      value: e ? t.actFps(fps(e.fps), e.measured) : '—',
      sub: e
        ? [t.actWhere(profile(e.profile), fps(e.low), fps(e.high), e.measured), t.actOther(profile(e.other.profile), fps(e.other.fps)), t.actRt(fps(e.fpsRt))].join(' · ')
        : t.actMissing[a.missing!]
    })
  if (pw?.race != null) facts.push({ label: t.pwRace, value: `${formatNumber(pw.race, 1)}%`, bar: pw.race, tip: t.pwRaceTip })
  if (a && a.rank !== null)
    facts.push({
      label: 'actiVIty',
      value: `#${a.rank}`,
      sub: [a.score !== null ? t.actScore(formatNumber(a.score, 0), a.verified) : null, a.status ? t.actStatus(a.status) : null].filter(Boolean).join(' · '),
      tip: t.actTip
    })
  if (e)
    facts.push({
      label: t.actAdvice,
      value: t.actPlayOn(profile(e.profile)),
      sub: `${e.heavy ? t.actHeavy : e.profile === 'series-x' ? t.actWhyX : t.actWhyS}${e.approx ? ` · ${t.actApprox}` : ''}`
    })
  const latest = p.versions.find((v) => v.tag === p.latestTag)
  // with the estimate the row is already full, and the version is on the button and in the header
  if (latest && facts.length < 4)
    facts.push({
      label: t.version,
      value: latest.tag,
      sub: latest.tag === p.installed?.tag ? t.yoursFrom(formatDate(latest.publishedAt)) : t.newestFrom(formatDate(latest.publishedAt))
    })
  const recommended = pw?.recommended || p.activity?.recommended
  const nothing = !pw && !p.activity
  if (facts.length === 0 && !recommended && !p.devPick) return <></>
  return (
    <section className={a ? 'card portwatch atividade' : 'card portwatch'} aria-label={a ? 'actiVIty' : 'PortWatch'}>
      {(recommended || p.devPick) && (
        <p className="portwatch__pick">
          {recommended && (
            <span className="selo" data-tom="novo" title={p.activity?.recommended ? t.actRecommendedTip : t.pwRecommendedTip}>
              {t.pwRecommendedFull}
            </span>
          )}
          {p.devPick && (
            <span className="selo" data-tom="novo" title={t.devPickTip}>
              {t.devPickFull}
            </span>
          )}
          {nothing && <span className="nota">{t.pwNotTracked}</span>}
        </p>
      )}
      <dl className="facts" data-count={facts.length}>
        {facts.map((f) => (
          <div key={f.label} className="fact" title={f.tip}>
            <dt>{f.label}</dt>
            <dd>
              <strong className="num">{f.value}</strong>
              {f.bar !== undefined && <span className="fact__bar" style={{ '--p': f.bar / 100 } as React.CSSProperties} aria-hidden="true" />}
              {f.sub && <span className="nota">{f.sub}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/**
 * OptiScaler in this port (only where providers.json offers it): turning it on downloads the official release
 * next to the executable; removing deletes only what the launcher put there.
 */
function OptiScalerRow({ p }: { p: ProviderInfo }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const t = useT().providers
  const o = p.optiscaler
  if (!o || !p.installed) return null
  const busy = p.task !== null
  const size = o.size ? ` · ${formatBytes(o.size)}` : ''
  return (
    <div className="summary__row optiscaler" aria-label="OptiScaler">
      <div title={o.manual && !o.installedTag ? t.optiManualTip : t.optiTip}>
        <strong>OptiScaler</strong>
        <p className="nota">{o.installedTag ? t.optiOn(o.installedTag) : o.manual ? t.optiManual : t.optiOff}</p>
      </div>
      <div className="summary__actions">
        <button
          className="botao-texto botao-icone"
          onClick={() => void act('shell:openLink', 'https://github.com/optiscaler/OptiScaler/wiki')}
          title={t.optiPageTip}
          aria-label={t.optiPageTip}
        >
          <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        {!busy && !o.installedTag && (
          <button className="botao-texto link" onClick={() => void act('optiscaler:install', p.id)} title={o.manual ? t.optiManualTip : t.optiTip}>
            {o.manual ? t.optiTakeOver : t.optiEnable}
            {size}
          </button>
        )}
        {!busy && o.installedTag && o.updateAvailable && o.latestTag && (
          <button className="botao-texto link" onClick={() => void act('optiscaler:install', p.id)}>
            {t.optiUpdate(o.latestTag)}
            {size}
          </button>
        )}
        {!busy && o.installedTag && (
          <ConfirmButton label={t.optiRemove} armedLabel={t.optiRemoveArmed} icon={null} onConfirm={() => void act('optiscaler:remove', p.id)} />
        )}
      </div>
    </div>
  )
}

/** The port's description: a short summary, with a button for the rest when it does not fit. */
function Description({ text }: { text: string }): React.JSX.Element {
  const t = useT().providers
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [clipped, setClipped] = useState(false)
  // open, nothing is clipped: the last answer stands, so the button stays to close it
  useEffect(() => {
    const el = ref.current
    if (!el || open) return
    const measure = (): void => setClipped(el.scrollHeight > el.clientHeight + 1)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text, open])
  return (
    <div className="port-about">
      <p ref={ref} id="port-about-text" className="ficha__descricao" data-open={open || undefined}>
        {text}
      </p>
      {clipped && (
        <button className="botao-texto link port-about__toggle" aria-expanded={open} aria-controls="port-about-text" onClick={() => setOpen(!open)}>
          {open ? t.aboutLess : t.aboutMore}
        </button>
      )}
    </div>
  )
}

function PortPage({ p, state, tab, setTab }: { p: ProviderInfo; state: ProvidersState; tab: Tab; setTab: (t: Tab) => void }): React.JSX.Element {
  const t = useT().providers
  const saves = useSaves(p)
  const status = [
    p.repo,
    p.installed ? null : t.notInstalled,
    p.fetching ? t.querying(p.site) : p.checkedAt ? t.checkedAgo(formatAgo(p.checkedAt)) : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <article className="ficha" aria-labelledby="port-name">
      <div className="ficha__page">
        <header className="ficha__topo">
          <PortIcon p={p} size={112} />
          <div className="ficha__titulo">
            <h1 className="ficha__nome" id="port-name">
              {p.name}
            </h1>
            <div className="ficha__status">
              {p.installed && (
                <span className="selo" data-tom="on">
                  {t.installedTag(p.installed.tag)}
                </span>
              )}
              <span className="nota" title={status}>
                {status}
              </span>
            </div>
            {p.description && <Description text={p.description} />}
          </div>
          <MainAction p={p} showPrerelease={state.showPrerelease} />
        </header>

        {p.fallbackFrom && (
          <p className="ficha__reserva" role="status">
            {t.usingFallback(p.site, p.fallbackFrom)}
          </p>
        )}
        {(p.error || p.releasesError) && (
          <p className="aviso ficha__erro" role="alert">
            {p.error ?? p.releasesError}
          </p>
        )}
        <NewerSaveOffer p={p} saves={saves} />
        <Sections p={p} state={state} tab={tab} setTab={setTab} saves={saves} />
      </div>
    </article>
  )
}

export function ProvidersPanel({ state }: { state: LauncherState }): React.JSX.Element {
  const { list, selected } = state.providers
  const current = list.find((p) => p.id === selected) ?? list[0]
  useAutoCheck()
  // the tab is shared by every port: comparing saves, you stay in Saves when changing ports
  const [tab, setTab] = useState<Tab>('overview')
  const t = useT().providers
  return (
    <section className="comando catalogo" aria-label={t.title}>
      <Indice state={state} current={current} />
      <PortPage key={current.id} p={current} state={state.providers} tab={tab} setTab={setTab} />
    </section>
  )
}
