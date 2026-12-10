import { useEffect } from 'react'
import { formatBytes } from '@shared/format'
import type { LauncherState, ProgressInfo } from '@shared/ipc'
import { CommandBar } from './components/CommandBar'
import { ProvidersPanel } from './components/ProvidersPanel'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TitleBar } from './components/TitleBar'
import { VideoBackdrop } from './components/VideoBackdrop'
import { connectLauncher, useLauncher } from './store/launcher'
import logo from './assets/img/logo-vi.png'

/** A única linha de subtítulo da moldura: o que está acontecendo agora, com número quando houver. */
function statusLine(state: LauncherState, progress: ProgressInfo | null): string {
  const done = progress && progress.totalBytes > 0 ? `${formatBytes(progress.completedBytes)} de ${formatBytes(progress.totalBytes)}` : null
  switch (state.phase) {
    case 'unconfigured':
      return 'O link do jogo ainda não foi configurado neste launcher.'
    case 'idle': {
      const size = state.size ? `${state.size.exact ? '' : 'cerca de '}${formatBytes(state.size.bytes)}` : null
      return size
        ? `Pronto para instalar: ${size} só do jogo; ports e cache de shaders ocupam espaço à parte.`
        : 'Pronto para instalar. Você escolhe o local e o nome da pasta antes do download.'
    }
    case 'resolving':
      return 'Encontrando quem compartilha o jogo e lendo a lista de arquivos.'
    case 'downloading':
      return done ? `${done} baixados.` : 'Baixando.'
    case 'paused':
      return done ? `Pausado em ${done}. Continua de onde parou.` : 'Pausado. Continua de onde parou.'
    case 'postInstall': {
      const running = state.steps.find((s) => s.status === 'running')
      return running ? `${running.label}.` : 'Finalizando a instalação.'
    }
    case 'ready': {
      const p = state.providers.list.find((x) => x.id === state.providers.selected)
      if (p?.task) return `${p.name}: instalando ${p.task.tag ?? ''}`.trim() + '.'
      if (p?.installed && p.updateAvailable) return `Nova versão de ${p.name}: ${p.latestTag}. Atualize quando quiser.`
      if (p?.installed) return `Pronto para jogar com ${p.name} ${p.installed.tag}.`
      if (p) return `Instale ${p.name} para jogar. As versões vêm das releases do GitHub.`
      return state.adopted ? `Usando o jogo em ${state.installDir}` : `Instalado em ${state.installDir}`
    }
    case 'error':
      return state.error ?? 'O download parou.'
  }
}

export function App(): React.JSX.Element {
  const state = useLauncher((s) => s.state)
  const progress = useLauncher((s) => s.progress)
  const actionError = useLauncher((s) => s.actionError)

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
              <p className="subtitulo" data-erro={state.phase === 'error' || undefined} title={statusLine(state, progress)}>
                {statusLine(state, progress)}
              </p>
              {state.providers.configError && (
                <p className="aviso" role="alert">
                  {state.providers.configError}
                </p>
              )}
              {actionError && (
                <p className="aviso" role="alert">
                  {actionError}
                </p>
              )}
            </header>
            {catalogo ? <ProvidersPanel state={state} /> : <CommandBar state={state} />}
          </main>
          <SettingsDrawer state={state} />
        </>
      )}
    </div>
  )
}
