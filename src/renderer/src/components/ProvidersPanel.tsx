import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpCircle,
  Archive,
  Download,
  ExternalLink,
  FolderInput,
  FolderOpen,
  Languages,
  LoaderCircle,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { formatAgo, formatBytes, formatDate } from '@shared/format'
import type { LauncherState, ProviderInfo, ProviderTask, ProviderVersion, ReleaseNote, SaveFrom, SavesOverview } from '@shared/ipc'
import { splitPortuguese } from '../lib/markdown'
import { useLauncher } from '../store/launcher'
import { Markdown } from './Markdown'
import { Tabular } from './Tabular'

/*
 * Tela de ports (jogo pronto). Estrutura dominante: índice + prontuário.
 * À esquerda, o índice pesquisável (aguenta dezenas de ports); à direita, a ficha do escolhido,
 * cujo miolo é a linha do tempo das versões com o changelog de cada uma. Escolher a versão é
 * clicar nela na linha do tempo (substitui o seletor).
 */

const TASK_LABEL: Record<ProviderTask['kind'], string> = {
  download: 'Baixando',
  extract: 'Extraindo',
  setup: 'Configurando',
  remove: 'Removendo'
}

function taskText(t: ProviderTask): string {
  // inteiro: cabe no CTA
  if (t.kind === 'download' && t.fraction !== null) return `${TASK_LABEL.download} ${Math.floor(t.fraction * 100)}%`
  return TASK_LABEL[t.kind]
}

/** Linha de situação de um port no índice. */
function rowMeta(p: ProviderInfo): { text: string; tone?: 'novo' | 'erro' | 'ok' } {
  if (p.task) return { text: p.task.tag ? `${taskText(p.task)} · ${p.task.tag}` : taskText(p.task) }
  if (p.error) return { text: 'Falhou: veja ao lado', tone: 'erro' }
  if (p.installed && p.updateAvailable) return { text: `${p.installed.tag} · nova: ${p.latestTag}`, tone: 'novo' }
  if (p.installed) return { text: `${p.installed.tag} instalada`, tone: 'ok' }
  if (p.releasesError) return { text: 'Sem acesso às versões', tone: 'erro' }
  return { text: 'Não instalado' }
}

function visibleVersions(p: ProviderInfo, showPrerelease: boolean): ProviderVersion[] {
  return p.versions.filter((v) => showPrerelease || !v.prerelease || v.tag === p.installed?.tag)
}

/** Versão escolhida na linha do tempo; se sumiu (filtro de pre-release), volta para a instalada ou a mais nova. */
function useChosen(p: ProviderInfo, showPrerelease: boolean): [string, (tag: string) => void] {
  const stored = useLauncher((s) => s.chosenVersion[p.id])
  const setStored = useLauncher((s) => s.setChosenVersion)
  const versions = visibleVersions(p, showPrerelease)
  const fallback = p.installed?.tag ?? p.latestTag ?? versions[0]?.tag ?? ''
  const chosen = stored && versions.some((v) => v.tag === stored) ? stored : fallback
  return [chosen, (tag) => setStored(p.id, tag)]
}

/** Busca sem acento e sem diferenciar maiúsculas. */
function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

type Filtro = 'todos' | 'instalados' | 'atualizar'

// ---------------------------------------------------------------- índice

function ProviderRow({ p, selected }: { p: ProviderInfo; selected: boolean }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const meta = rowMeta(p)
  const ref = useRef<HTMLLabelElement>(null)
  // o escolhido fica à vista quando a lista é longa
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <label ref={ref} className="provider" data-selecionado={selected || undefined}>
      <input type="radio" name="provider" className="provider__radio" checked={selected} onChange={() => void act('provider:select', p.id)} />
      <span className="provider__texto">
        <span className="provider__nome">{p.name}</span>
        <span className="provider__meta" data-tom={meta.tone}>
          {p.task && <LoaderCircle size={12} strokeWidth={2} className="girando" aria-hidden="true" />}
          {meta.text}
        </span>
      </span>
      {p.task?.kind === 'download' && p.task.fraction !== null && (
        <span className="provider__barra" style={{ '--p': p.task.fraction } as React.CSSProperties} aria-hidden="true" />
      )}
    </label>
  )
}

function Indice({ state, current }: { state: LauncherState; current: ProviderInfo }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const { list, checking } = state.providers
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
    return list.filter((p) => {
      if (filtro === 'instalados' && !p.installed) return false
      if (filtro === 'atualizar' && !(p.installed && p.updateAvailable)) return false
      return !q || norm(`${p.name} ${p.description} ${p.repo} ${p.id}`).includes(q)
    })
  }, [list, query, filtro])

  const filtros: { id: Filtro; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'instalados', label: 'Instalados' },
    { id: 'atualizar', label: 'Atualizar' }
  ]

  return (
    <div className="indice">
      <div className="indice__topo">
        <h2 className="rotulo" id="indice-titulo">
          Ports <span className="indice__total num">{list.length}</span>
        </h2>
        <button className="botao-texto" onClick={() => void act('provider:check')} disabled={checking} title="Procurar versões novas dos ports instalados">
          <RefreshCw size={14} strokeWidth={2} className={checking ? 'girando' : undefined} aria-hidden="true" />
          {checking ? 'Verificando' : 'Verificar'}
        </button>
      </div>

      <label className="busca">
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        <input
          ref={busca}
          type="search"
          className="busca__campo"
          placeholder="Buscar port"
          aria-label="Buscar port"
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

      <div className="filtros" role="radiogroup" aria-label="Mostrar">
        {filtros.map((f) => (
          <label key={f.id} className="filtro" data-ativo={filtro === f.id || undefined} data-destaque={(f.id === 'atualizar' && counts.atualizar > 0) || undefined}>
            <input type="radio" name="filtro" checked={filtro === f.id} onChange={() => setFiltro(f.id)} />
            {f.label}
            <span className="filtro__n num">{counts[f.id]}</span>
          </label>
        ))}
      </div>

      <div role="radiogroup" aria-labelledby="indice-titulo" className="indice__lista">
        {shown.map((p) => (
          <ProviderRow key={p.id} p={p} selected={p.id === current.id} />
        ))}
        {shown.length === 0 && (
          <p className="indice__vazio">
            {query ? `Nenhum port com "${query.trim()}".` : filtro === 'atualizar' ? 'Todos os instalados estão na versão mais nova.' : 'Nenhum port instalado ainda.'}
          </p>
        )}
      </div>

      <div className="indice__rodape">
        <button className="botao-texto botao-texto--colado" onClick={() => void act('game:openFolder')}>
          <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Pasta do jogo
        </button>
        <button className="botao-texto" onClick={() => void act('ports:openDir')}>
          <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Pasta dos ports
        </button>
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
  title
}: {
  label: string
  armedLabel: string
  icon: React.ReactNode
  onConfirm: () => void
  disabled?: boolean
  title?: string
}): React.JSX.Element {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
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
  return (
    <ConfirmButton
      label="Remover"
      armedLabel="Clique de novo para apagar"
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

/** Texto da versão: começa recolhido; release bilíngue mostra a parte em português primeiro. */
function Notas({ text }: { text: string | undefined }): React.JSX.Element {
  const [aberto, setAberto] = useState(false)
  const [original, setOriginal] = useState(false)
  const [corta, setCorta] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const split = useMemo(() => splitPortuguese(text ?? ''), [text])
  const shown = split.pt && !original ? split.pt : split.original || split.pt || ''
  useLayoutEffect(() => {
    const el = box.current
    if (el) setCorta(el.scrollHeight > el.clientHeight + 2)
  }, [shown, aberto])

  if (text === undefined) return <p className="nota versao__sem">Carregando notas…</p>
  if (!text.trim()) return <p className="nota versao__sem">Sem notas nesta versão.</p>
  return (
    <div className="versao__notas">
      <div ref={box} className="versao__texto" data-aberto={aberto || undefined}>
        <Markdown text={shown} />
      </div>
      <div className="versao__mais">
        {(corta || aberto) && (
          <button className="botao-texto botao-texto--colado" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
            {aberto ? 'Mostrar menos' : 'Mostrar tudo'}
          </button>
        )}
        {split.pt && (
          <button className="botao-texto" onClick={() => setOriginal(!original)}>
            <Languages size={14} strokeWidth={2} aria-hidden="true" />
            {original ? 'Em português' : 'Original'}
          </button>
        )}
      </div>
    </div>
  )
}

function Badges({ v, p }: { v: ProviderVersion; p: ProviderInfo }): React.JSX.Element {
  return (
    <span className="selos">
      {v.tag === p.installed?.tag && <span className="selo" data-tom="ok">instalada</span>}
      {v.tag === p.latestTag && <span className="selo" data-tom="novo">mais nova</span>}
      {v.prerelease && <span className="selo">pre-release</span>}
      {v.size === null && <span className="selo" data-tom="erro">sem arquivo</span>}
    </span>
  )
}

type Aba = 'versoes' | 'saves'

/**
 * Miolo da ficha: abas Versões (linha do tempo com changelog) e Saves. As duas ocupam o mesmo lugar e
 * rolam por dentro; o rodapé (Jogar) fica.
 */
function Secoes({ p, showPrerelease, aba, setAba }: { p: ProviderInfo; showPrerelease: boolean; aba: Aba; setAba: (a: Aba) => void }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const versions = visibleVersions(p, showPrerelease)
  const novas = p.installed ? versions.filter((v) => v.publishedAt > p.installed!.publishedAt).length : 0
  const atual: Aba = p.hasSaves ? aba : 'versoes'
  const tabs: { id: Aba; label: React.ReactNode }[] = [
    {
      id: 'versoes',
      label: (
        <>
          Versões {versions.length > 0 && <span className="num">{versions.length}</span>}
        </>
      )
    },
    ...(p.hasSaves ? [{ id: 'saves' as const, label: 'Saves' }] : [])
  ]
  return (
    <section className="versoes">
      <div className="versoes__topo">
        <div className="abas" role="tablist" aria-label={`Seções de ${p.name}`}>
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`aba-${t.id}-${p.id}`}
              aria-selected={atual === t.id}
              aria-controls={`painel-${t.id}-${p.id}`}
              className="aba"
              onClick={() => setAba(t.id)}
            >
              {t.label}
            </button>
          ))}
          {atual === 'versoes' && novas > 0 && (
            <span className="versoes__novas nota">
              {novas} {novas === 1 ? 'nova' : 'novas'} desde a {p.installed!.tag}
            </span>
          )}
        </div>
        {atual === 'versoes' && (
          <label className="caixa">
            <input type="checkbox" checked={showPrerelease} onChange={(e) => void act('provider:setPrerelease', e.target.checked)} />
            Mostrar pre-releases
          </label>
        )}
      </div>
      <div className="versoes__painel" role="tabpanel" id={`painel-${atual}-${p.id}`} aria-labelledby={`aba-${atual}-${p.id}`}>
        {atual === 'versoes' ? <LinhaDoTempo p={p} showPrerelease={showPrerelease} /> : <SavesView p={p} />}
      </div>
    </section>
  )
}

function LinhaDoTempo({ p, showPrerelease }: { p: ProviderInfo; showPrerelease: boolean }): React.JSX.Element {
  const versions = visibleVersions(p, showPrerelease)
  const [chosen, setChosen] = useChosen(p, showPrerelease)
  const notes = useNotes(p)
  const busy = p.task !== null

  return (
    <>
      {versions.length === 0 ? (
        <p className="versoes__vazio">
          {p.fetching ? (
            <>
              <LoaderCircle size={14} strokeWidth={2} className="girando" aria-hidden="true" /> Buscando versões no GitHub…
            </>
          ) : p.releasesError ? (
            'Versões indisponíveis agora.'
          ) : (
            'Nenhuma release publicada ainda.'
          )}
        </p>
      ) : (
        <ol className="linha-versoes" role="radiogroup" aria-label={`Versão de ${p.name}`}>
          {versions.map((v) => (
            <li
              key={v.tag}
              className="versao"
              data-escolhida={v.tag === chosen || undefined}
              data-instalada={v.tag === p.installed?.tag || undefined}
              data-nova={(p.installed && v.publishedAt > p.installed.publishedAt) || undefined}
            >
              <label className="versao__topo">
                <input
                  type="radio"
                  name={`versao-${p.id}`}
                  className="versao__radio"
                  checked={v.tag === chosen}
                  disabled={busy || v.size === null}
                  onChange={() => setChosen(v.tag)}
                />
                <span className="versao__ponto" aria-hidden="true" />
                <span className="versao__tag">{v.tag}</span>
                {v.name !== v.tag && <span className="versao__nome">{v.name}</span>}
                <Badges v={v} p={p} />
                <span className="versao__quando nota">
                  {formatDate(v.publishedAt)}
                  {v.size ? ` · ${formatBytes(v.size)}` : ''}
                </span>
              </label>
              <Notas text={notes ? (notes[v.tag] ?? '') : undefined} />
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

// ---------------------------------------------------------------- saves

function resumo(s: { files: number; size: number }): string {
  return `${s.files} ${s.files === 1 ? 'arquivo' : 'arquivos'} · ${formatBytes(s.size)}`
}

/** Visão dos saves (sob demanda). Recarrega ao trocar de versão instalada ou depois de uma ação. */
function useSaves(p: ProviderInfo): [SavesOverview | null, () => void] {
  const act = useLauncher((s) => s.act)
  const [data, setData] = useState<SavesOverview | null>(null)
  const [n, setN] = useState(0)
  const key = `${p.id}|${p.installed?.tag ?? ''}|${p.task?.kind ?? ''}|${n}`
  useEffect(() => {
    let live = true
    void act('saves:overview', p.id).then((o) => {
      if (live && o) setData(o)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [data, () => setN((x) => x + 1)]
}

/**
 * Aba Saves: os saves de agora (abrir a pasta, guardar cópia) e de onde trazer outros: os atuais de
 * outro port ou uma cópia guardada (de qualquer port e versão). Trazer guarda os atuais antes.
 */
function SavesView({ p }: { p: ProviderInfo }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [ov, refresh] = useSaves(p)
  const [aviso, setAviso] = useState<string | null>(null)
  const pode = p.installed !== null && p.task === null

  const trazer = async (from: SaveFrom, nome: string): Promise<void> => {
    setAviso(null)
    const r = await act('saves:restore', p.id, from)
    // undefined = falhou (o erro aparece na ficha); null = trouxe, e não havia saves aqui para guardar
    if (r !== undefined) setAviso(`Saves de ${nome} trazidos para ${p.name}.${r ? ' Os que estavam aqui viraram uma cópia.' : ''}`)
    refresh()
  }
  const daPasta = async (): Promise<void> => {
    setAviso(null)
    const r = await act('saves:importFolder', p.id)
    if (r) setAviso(`Saves de ${r.from} trazidos para ${p.name}.${r.saved ? ' Os que estavam aqui viraram uma cópia.' : ''}`)
    refresh()
  }
  const guardar = async (): Promise<void> => {
    setAviso(null)
    const c = await act('saves:backup', p.id)
    if (c) setAviso(`Cópia guardada: ${p.name} ${c.tag ?? ''}.`.replace(' .', '.'))
    refresh()
  }

  if (!ov) return <p className="versoes__vazio nota">Lendo os saves…</p>
  const vazio = ov.others.length === 0 && ov.copies.length === 0
  return (
    <div className="saves">
      <div className="saves__atual">
        <div className="saves__texto">
          <p className="saves__titulo">
            {!p.installed ? `Instale ${p.name} para usar saves.` : ov.current ? `Saves de ${p.name} ${p.installed.tag}` : 'Nenhum save ainda'}
          </p>
          <p className="nota saves__meta" title={ov.path ?? undefined}>
            {p.installed && ov.current
              ? `${resumo(ov.current)}${ov.current.modifiedAt ? ` · alterados ${formatAgo(ov.current.modifiedAt)}` : ''}`
              : p.installed
                ? 'Pasta vazia: jogue uma vez ou traga saves de outro port.'
                : 'Dá para trazer saves de outro port depois de instalar.'}
            {ov.path && <span className="saves__caminho"> · {ov.path.replaceAll('/', '\\')}</span>}
          </p>
        </div>
        <div className="saves__acoes">
          {p.installed && (
            <button className="botao-texto" onClick={() => void act('saves:open', p.id).then(refresh)}>
              <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Abrir pasta
            </button>
          )}
          {/* só há o que guardar quando há save */}
          {ov.current && pode && (
            <button className="botao-texto" onClick={() => void guardar()}>
              <Archive size={16} strokeWidth={2} aria-hidden="true" /> Guardar cópia
            </button>
          )}
        </div>
      </div>

      <p className="saves__aviso nota" role="status">
        {aviso}
      </p>

      <div className="saves__topo">
        <h3 className="rotulo">Trazer saves para {p.name}</h3>
        <div className="saves__acoes">
          {/* port instalado fora do launcher: escolhe a pasta dele e o launcher acha data952987A\saves */}
          <button className="botao-texto" disabled={!pode} onClick={() => void daPasta()} title="Escolha a pasta de um port instalado fora do launcher (ou a própria pasta de saves)">
            <FolderInput size={16} strokeWidth={2} aria-hidden="true" /> De outra pasta
          </button>
          <button className="botao-texto" onClick={() => void act('saves:openCopies')}>
            <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Cópias
          </button>
        </div>
      </div>
      {vazio ? (
        <p className="versoes__vazio nota">
          Nenhum outro port com saves e nenhuma cópia guardada. Para trazer de um port instalado fora do launcher, use “De outra
          pasta”. O launcher guarda uma cópia sozinho antes de atualizar, voltar versão, remover ou trazer saves.
        </p>
      ) : (
        <ul className="origens" aria-label={`Saves para trazer para ${p.name}`}>
          {ov.others.map((o) => (
            <li key={`port-${o.portId}`} className="origem">
              <span className="origem__texto">
                <span className="origem__nome">
                  {o.portName} <span className="origem__tag">{o.tag}</span> <span className="selo" data-tom="ok">atuais</span>
                </span>
                <span className="nota origem__meta">
                  {o.modifiedAt ? `alterados ${formatAgo(o.modifiedAt)} · ` : ''}
                  {resumo(o)}
                </span>
              </span>
              <ConfirmButton
                label="Trazer"
                armedLabel="Confirmar"
                title={`Troca os saves de ${p.name} pelos de ${o.portName}`}
                icon={<ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />}
                disabled={!pode}
                onConfirm={() => void trazer({ port: o.portId }, `${o.portName} ${o.tag ?? ''}`.trim())}
              />
              {/* lugar da lixeira das cópias: os "Trazer" ficam numa coluna só */}
              <span className="origem__vazio" aria-hidden="true" />
            </li>
          ))}
          {ov.copies.map((c) => (
            <li key={c.key} className="origem" data-deste={c.portId === p.id || undefined}>
              <span className="origem__texto">
                <span className="origem__nome">
                  {c.portName} {c.tag && <span className="origem__tag">{c.tag}</span>}
                </span>
                <span className="nota origem__meta">
                  {formatAgo(c.createdAt)} · {c.note} · {resumo(c)}
                </span>
              </span>
              <ConfirmButton
                label="Trazer"
                armedLabel="Confirmar"
                title={`Troca os saves de ${p.name} por esta cópia`}
                icon={<ArrowDownToLine size={16} strokeWidth={2} aria-hidden="true" />}
                disabled={!pode}
                onConfirm={() => void trazer({ copy: c.key }, `${c.portName} ${c.tag ?? ''}`.trim())}
              />
              <ConfirmButton
                label=""
                armedLabel="Apagar"
                title="Apagar esta cópia"
                icon={<Trash2 size={16} strokeWidth={2} aria-hidden="true" />}
                onConfirm={() => void act('saves:deleteCopy', c.key).then(refresh)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function MainAction({ p, showPrerelease }: { p: ProviderInfo; showPrerelease: boolean }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [chosen] = useChosen(p, showPrerelease)
  if (p.task)
    return (
      <button className="cta" disabled aria-busy="true">
        <LoaderCircle size={20} strokeWidth={2} className="girando" aria-hidden="true" />
        <span className="num">
          <Tabular text={taskText(p.task)} />
        </span>
      </button>
    )
  if (p.installed)
    return (
      <div className="cta-grupo">
        {p.playOptions.map((label, i) => (
          <button key={label} className="cta" onClick={() => void act('game:play', i)}>
            <Play size={20} strokeWidth={2} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
    )
  const canInstall = visibleVersions(p, showPrerelease).some((v) => v.tag === chosen && v.size !== null)
  return (
    <button className="cta" disabled={!canInstall} onClick={() => void act('provider:install', p.id, chosen || null)}>
      <Download size={20} strokeWidth={2} aria-hidden="true" /> Instalar
    </button>
  )
}

/** Ação da versão escolhida (secundária: o CTA continua sendo Jogar). */
function VersionAction({ p, showPrerelease }: { p: ProviderInfo; showPrerelease: boolean }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const [chosen] = useChosen(p, showPrerelease)
  const v = visibleVersions(p, showPrerelease).find((x) => x.tag === chosen)
  if (p.task?.kind === 'download')
    return (
      <button className="botao-texto botao-texto--colado" onClick={() => void act('provider:cancel', p.id)}>
        <X size={16} strokeWidth={2} aria-hidden="true" /> Cancelar
      </button>
    )
  if (p.task || !p.installed) return null
  if (v && v.tag !== p.installed.tag && v.size !== null) {
    const newer = v.publishedAt > p.installed.publishedAt
    return (
      <button className="botao" onClick={() => void act('provider:install', p.id, v.tag)}>
        {newer ? <ArrowUpCircle size={16} strokeWidth={2} aria-hidden="true" /> : <Download size={16} strokeWidth={2} aria-hidden="true" />}
        {newer ? `Atualizar para ${v.tag}` : `Voltar para ${v.tag}`}
      </button>
    )
  }
  // escolhida = instalada, mas há versão nova: oferece direto, sem precisar escolher
  if (p.updateAvailable && p.latestTag)
    return (
      <button className="botao" onClick={() => void act('provider:install', p.id, p.latestTag)}>
        <ArrowUpCircle size={16} strokeWidth={2} aria-hidden="true" /> Atualizar para {p.latestTag}
      </button>
    )
  return null
}

function Ficha({ p, showPrerelease, aba, setAba }: { p: ProviderInfo; showPrerelease: boolean; aba: Aba; setAba: (a: Aba) => void }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [chosen] = useChosen(p, showPrerelease)
  const v = p.versions.find((x) => x.tag === chosen)
  const busy = p.task !== null
  const status = [
    p.installed ? `${p.installed.tag} instalada` : 'Não instalado',
    p.fetching ? 'consultando o GitHub' : p.checkedAt ? `consultado ${formatAgo(p.checkedAt)}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <article className="ficha" aria-labelledby={`ficha-${p.id}`}>
      <header className="ficha__topo">
        <div className="ficha__titulo">
          <h2 className="ficha__nome" id={`ficha-${p.id}`}>
            {p.name}
          </h2>
          <p className="ficha__status nota" title={`${p.repo} · ${status}`}>
            {p.repo} · {status}
          </p>
        </div>
        <div className="ficha__ferramentas">
          <button className="botao-texto" onClick={() => void act('provider:openPage', p.id, null)} title={`Abrir ${p.repo} no GitHub`}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> GitHub
          </button>
          {p.installed && !busy && (
            <>
              <button className="botao-texto" onClick={() => void act('provider:openFolder', p.id)}>
                <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Pasta
              </button>
              <RemoveButton id={p.id} />
            </>
          )}
        </div>
      </header>

      {(p.error || p.releasesError) && (
        <p className="ficha__erro" role="alert">
          {p.error ?? p.releasesError}
        </p>
      )}
      {p.description && <p className="ficha__descricao">{p.description}</p>}

      <Secoes p={p} showPrerelease={showPrerelease} aba={aba} setAba={setAba} />

      <footer className="ficha__rodape">
        <div className="ficha__versao">
          <VersionAction p={p} showPrerelease={showPrerelease} />
          {/* só quando diz algo novo: instalada e escolhida iguais já aparecem na linha do tempo */}
          {v && !p.task && (!p.installed || (v.tag !== p.installed.tag && !p.updateAvailable)) && (
            <span className="nota ficha__escolhida">
              {p.installed ? 'Escolhida' : 'Vai instalar'}: {v.tag}
              {v.size ? ` · ${formatBytes(v.size)}` : ''}
            </span>
          )}
        </div>
        <MainAction p={p} showPrerelease={showPrerelease} />
      </footer>
    </article>
  )
}

export function ProvidersPanel({ state }: { state: LauncherState }): React.JSX.Element {
  const { list, selected, showPrerelease } = state.providers
  const current = list.find((p) => p.id === selected) ?? list[0]
  // a aba vale para todos: quem está comparando saves continua em Saves ao trocar de port
  const [aba, setAba] = useState<Aba>('versoes')
  return (
    <section className="comando catalogo" aria-label="Ports">
      <Indice state={state} current={current} />
      <Ficha key={current.id} p={current} showPrerelease={showPrerelease} aba={aba} setAba={setAba} />
    </section>
  )
}
