import { ExternalLink, RefreshCw, RotateCcw } from 'lucide-react'
import { formatAgo, formatPercent } from '@shared/format'
import type { LauncherState } from '@shared/ipc'
import { useLauncher, useT } from '../store/launcher'

/**
 * Aviso na moldura. Logo ao abrir, mostra a versão nova sendo baixada (o launcher reinicia sozinho
 * ao terminar); se não deu para reiniciar sozinho, um clique reinicia e atualiza.
 */
export function UpdateNotice({ state }: { state: LauncherState }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const t = useT().update
  const u = state.appUpdate
  if (u.auto && u.version && (u.status === 'downloading' || u.status === 'ready')) {
    const pct = u.status === 'downloading' && u.fraction !== null ? formatPercent(u.fraction) : null
    return (
      <p className="aviso aviso--update" role="status">
        <RefreshCw size={16} strokeWidth={2} aria-hidden="true" className="girando" /> <span>{t.autoUpdating(u.version, pct)}</span>
      </p>
    )
  }
  if (u.status !== 'ready' || !u.version) return null
  return (
    <p className="aviso aviso--update" role="status">
      <span>{t.ready(u.version)}</span>
      <button className="botao-texto botao-texto--colado" onClick={() => void act('update:apply')}>
        <RotateCcw size={16} strokeWidth={2} aria-hidden="true" /> {t.restart}
      </button>
    </p>
  )
}

/** Linha de estado da atualização (Ajustes). */
function statusText(state: LauncherState, t: ReturnType<typeof useT>['update']): string {
  const u = state.appUpdate
  switch (u.status) {
    case 'off':
      return t.devBuild
    case 'checking':
      return t.checking
    case 'downloading':
      return t.downloading(u.version ?? '', u.fraction !== null ? formatPercent(u.fraction) : null)
    case 'ready':
      return t.ready(u.version ?? '')
    case 'error':
      return u.error ?? ''
    case 'idle':
      return u.checkedAt ? `${t.upToDate} ${t.checkedAgo(formatAgo(u.checkedAt))}` : ''
  }
}

/** Seção dos Ajustes: versão atual, estado e ações. */
export function UpdateSection({ state }: { state: LauncherState }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().update
  const u = state.appUpdate
  const busy = u.status === 'checking' || u.status === 'downloading'
  const text = statusText(state, t)
  return (
    <section className="gaveta__grupo" aria-labelledby="atualizacao-titulo">
      <span className="rotulo" id="atualizacao-titulo">
        {t.section}
      </span>
      <p className="num">{t.version(u.current)}</p>
      {u.updatedFrom && <p className="nota">{t.updated(u.updatedFrom, u.current)}</p>}
      {text && (
        <p className="nota" data-erro={u.status === 'error' || undefined} role={u.status === 'error' ? 'alert' : undefined}>
          {text}
        </p>
      )}
      {u.status !== 'off' && (
        <div className="gaveta__linha">
          {u.status === 'ready' ? (
            <button className="botao" onClick={() => void act('update:apply')}>
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" /> {t.restart}
            </button>
          ) : (
            <button className="botao" disabled={busy} onClick={() => void act('update:check')}>
              <RefreshCw size={16} strokeWidth={2} aria-hidden="true" className={busy ? 'girando' : undefined} /> {t.checkNow}
            </button>
          )}
          {u.version && (
            <button className="botao-texto" onClick={() => void act('update:openPage')}>
              {t.releaseNotes} <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  )
}
