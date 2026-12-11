import { useEffect } from 'react'
import { formatBytes } from '@shared/format'
import type { Messages } from '@shared/i18n'
import type { LauncherState, ProgressInfo } from '@shared/ipc'
import { CommandBar } from './components/CommandBar'
import { ProvidersPanel } from './components/ProvidersPanel'
import { SettingsDrawer } from './components/SettingsDrawer'
import { SupportPopup } from './components/SupportPopup'
import { TitleBar } from './components/TitleBar'
import { UpdateNotice } from './components/UpdateSection'
import { VerifyNotice } from './components/VerifyFiles'
import { VideoBackdrop } from './components/VideoBackdrop'
import { connectLauncher, useLauncher, useT } from './store/launcher'
import logo from './assets/img/logo-vi.png'

/** A única linha de subtítulo da moldura: o que está acontecendo agora, com número quando houver. */
function statusLine(state: LauncherState, progress: ProgressInfo | null, t: Messages['app']): string {
  const done = progress && progress.totalBytes > 0 ? t.bytesOf(formatBytes(progress.completedBytes), formatBytes(progress.totalBytes)) : null
  switch (state.phase) {
    case 'unconfigured':
      return t.unconfigured
    case 'idle': {
      const size = state.size ? t.sizeApprox(formatBytes(state.size.bytes), state.size.exact) : null
      return size ? t.readyToInstallSize(size) : t.readyToInstall
    }
    case 'resolving':
      return t.resolving
    case 'downloading':
      if (state.verify.repairing) return t.repairing(done)
      return done ? t.downloadedOf(done) : t.downloading
    case 'paused':
      if (state.verify.repairing) return t.repairPaused(done)
      return done ? t.pausedAt(done) : t.paused
    case 'verifying':
      return t.verifying(done)
    case 'postInstall': {
      const running = state.steps.find((s) => s.status === 'running')
      return running ? `${running.label}.` : t.finishing
    }
    case 'ready': {
      const p = state.providers.list.find((x) => x.id === state.providers.selected)
      if (p?.task) return p.task.kind === 'remove' ? t.removing(p.name) : t.installing(p.name, p.task.tag)
      if (p?.installed && p.updateAvailable) return t.updateAvailable(p.name, p.latestTag)
      if (p?.installed) return t.readyToPlay(p.name, p.installed.tag)
      if (p) return t.installToPlay(p.name, p.site)
      return state.adopted ? t.usingGameIn(state.installDir) : t.installedIn(state.installDir)
    }
    case 'error':
      return state.error ?? t.downloadStopped
  }
}

export function App(): React.JSX.Element {
  const state = useLauncher((s) => s.state)
  const progress = useLauncher((s) => s.progress)
  const actionError = useLauncher((s) => s.actionError)
  const t = useT()

  useEffect(() => connectLauncher(), [])
  // jogo pronto com ports: a moldura encolhe numa linha e o catálogo ganha a altura
  const catalogo = state?.phase === 'ready' && state.providers.list.length > 0

  return (
    <div className="palco" data-fase={state?.phase}>
      <VideoBackdrop />
      <div className="veu" aria-hidden="true" />
      <TitleBar />
      {state && (
        <>
          <main className="cena" data-catalogo={catalogo || undefined}>
            <header className="moldura">
              <img className="logo-jogo" src={logo} alt="" width={480} height={339} decoding="async" />
              {state.tagline && <p className="sobrelinha">{state.tagline}</p>}
              <h1 className="titulo-jogo">{state.gameName}</h1>
              <p className="subtitulo" data-erro={state.phase === 'error' || undefined} title={statusLine(state, progress, t.app)}>
                {statusLine(state, progress, t.app)}
              </p>
              {state.planProblem && (
                <p className="aviso" role="alert">
                  {state.planProblem}
                </p>
              )}
              {state.providers.configError && (
                <p className="aviso" role="alert">
                  {state.providers.configError}
                </p>
              )}
              <UpdateNotice state={state} />
              <VerifyNotice state={state} />
              {actionError && (
                <p className="aviso" role="alert">
                  {actionError}
                </p>
              )}
            </header>
            {catalogo ? <ProvidersPanel state={state} /> : <CommandBar state={state} />}
          </main>
          <SettingsDrawer state={state} />
          {state.supportPopup && <SupportPopup />}
        </>
      )}
    </div>
  )
}
