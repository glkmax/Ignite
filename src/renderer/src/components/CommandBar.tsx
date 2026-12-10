import { useEffect, useState } from 'react'
import { Check, Download, FolderOpen, FolderSearch, LoaderCircle, Pause, Play, RotateCcw, X } from 'lucide-react'
import { formatBytes, formatEta, formatPercent, formatSpeed } from '@shared/format'
import type { LauncherState, Phase, ProgressInfo, StepInfo } from '@shared/ipc'
import { useLauncher } from '../store/launcher'
import { ProgressTimeline } from './ProgressTimeline'
import { Tabular } from './Tabular'

const PHASE_LABEL: Record<Phase, string> = {
  unconfigured: 'Download',
  idle: 'Download',
  resolving: 'Conectando',
  downloading: 'Baixando',
  paused: 'Pausado',
  postInstall: 'Preparando',
  ready: 'Instalado',
  error: 'Interrompido'
}

function stepsFraction(steps: StepInfo[]): number {
  if (steps.length === 0) return 1
  const sum = steps.reduce((acc, s) => acc + (s.status === 'done' ? 1 : s.status === 'running' ? (s.fraction ?? 0) : 0), 0)
  return sum / steps.length
}

function shownFraction(phase: Phase, progress: ProgressInfo | null, steps: StepInfo[]): number {
  if (phase === 'ready') return 1
  if (phase === 'postInstall') return stepsFraction(steps)
  return progress?.fraction ?? 0
}

function Instrument({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="instrumento">
      <span className="rotulo">{label}</span>
      <span className="instrumento__valor num">
        <Tabular text={value} />
      </span>
    </div>
  )
}

function sizeText(size: LauncherState['size']): string {
  if (!size) return '—'
  return `${size.exact ? '' : '~'}${formatBytes(size.bytes)}`
}

function Instruments({ phase, progress, size }: { phase: Phase; progress: ProgressInfo | null; size: LauncherState['size'] }): React.JSX.Element {
  const active = phase === 'downloading'
  const started = progress !== null && progress.totalBytes > 0
  return (
    <div className="instrumentos">
      <Instrument label="Velocidade" value={active && progress ? formatSpeed(progress.speed) : '—'} />
      <Instrument label="Restante" value={active && progress ? formatEta(progress.eta) : '—'} />
      {/* antes de baixar: o tamanho (estimado com ~, ou exato); depois: quanto já veio */}
      {started ? (
        <Instrument label="Baixado" value={`${formatBytes(progress.completedBytes)} de ${formatBytes(progress.totalBytes)}`} />
      ) : (
        <Instrument label="Jogo" value={sizeText(size)} />
      )}
      <Instrument label="Conexões" value={active && progress ? `${progress.peers}` : '—'} />
    </div>
  )
}

function Steps({ steps }: { steps: StepInfo[] }): React.JSX.Element {
  if (steps.length === 0) return <p className="passos__vazio">Conferindo os arquivos do jogo.</p>
  return (
    <ol className="passos">
      {steps.map((s) => (
        <li key={s.id} className="passo" data-status={s.status}>
          <span className="passo__icone" aria-hidden="true">
            {s.status === 'done' ? <Check size={16} strokeWidth={2} /> : s.status === 'running' ? <LoaderCircle size={16} strokeWidth={2} className="girando" /> : null}
          </span>
          {s.label}
          {s.status === 'running' && s.fraction !== undefined && <span className="num passo__pct">
              <Tabular text={`${formatPercent(s.fraction)}%`} />
            </span>}
        </li>
      ))}
    </ol>
  )
}

function MainAction({ state }: { state: LauncherState }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [busy, setBusy] = useState(false)
  // ocupado = ignora clique duplo, sem trocar o visual (o estado novo chega do main em seguida)
  const run = (fn: () => Promise<unknown>) => async () => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const common = { className: 'cta', 'aria-busy': busy || undefined }
  switch (state.phase) {
    case 'unconfigured':
      return (
        <button {...common} disabled title="O link do jogo ainda não foi configurado">
          Indisponível
        </button>
      )
    case 'idle':
      return (
        <button {...common} onClick={run(() => act('download:start'))}>
          <Download size={20} strokeWidth={2} aria-hidden="true" /> Instalar
        </button>
      )
    case 'resolving':
    case 'downloading':
      return (
        <button {...common} onClick={run(() => act('download:pause'))}>
          <Pause size={20} strokeWidth={2} aria-hidden="true" /> Pausar
        </button>
      )
    case 'paused':
      return (
        <button {...common} onClick={run(() => act('download:resume'))}>
          <Play size={20} strokeWidth={2} aria-hidden="true" /> Retomar
        </button>
      )
    case 'postInstall':
      return (
        <button {...common} disabled>
          <LoaderCircle size={20} strokeWidth={2} className="girando" aria-hidden="true" /> Preparando
        </button>
      )
    case 'ready':
      return (
        <button {...common} onClick={run(() => act('game:play'))}>
          <Play size={20} strokeWidth={2} aria-hidden="true" /> Jogar
        </button>
      )
    case 'error':
      return (
        <button {...common} onClick={run(() => act('download:start'))}>
          <RotateCcw size={20} strokeWidth={2} aria-hidden="true" /> Tentar de novo
        </button>
      )
  }
}

/** Cancelar apaga o que já foi baixado: pede um segundo clique em vez de abrir modal. */
function CancelButton(): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button
      className="botao-texto"
      data-perigo={armed || undefined}
      onClick={() => {
        if (!armed) return setArmed(true)
        setArmed(false)
        void act('download:cancel')
      }}
    >
      <X size={16} strokeWidth={2} aria-hidden="true" />
      {armed ? 'Clique de novo para apagar o download' : 'Cancelar download'}
    </button>
  )
}

function SecondaryAction({ phase }: { phase: Phase }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  if (phase === 'resolving' || phase === 'downloading' || phase === 'paused' || phase === 'error') return <CancelButton />
  if (phase === 'ready')
    return (
      <button className="botao-texto" onClick={() => void act('game:openFolder')}>
        <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Abrir pasta do jogo
      </button>
    )
  if (phase === 'idle' || phase === 'unconfigured')
    return (
      <button className="botao-texto" onClick={() => void act('game:locate')}>
        <FolderSearch size={16} strokeWidth={2} aria-hidden="true" /> Já tenho o jogo
      </button>
    )
  return null
}

export function CommandBar({ state }: { state: LauncherState }): React.JSX.Element {
  const progress = useLauncher((s) => s.progress)
  const { phase, steps } = state
  const fraction = shownFraction(phase, progress, steps)
  const muted = phase === 'idle' || phase === 'unconfigured' || phase === 'resolving'

  return (
    <section className="comando" aria-label="Download do jogo">
      <div className="comando__numero">
        <span className="rotulo" data-erro={phase === 'error' || undefined}>
          {PHASE_LABEL[phase]}
        </span>
        <span className="numero-grande num" data-apagado={muted || undefined}>
          {phase === 'unconfigured' ? '—' : <Tabular text={formatPercent(fraction)} />}
          {phase !== 'unconfigured' && <span className="numero-grande__unidade">%</span>}
        </span>
      </div>

      <div className="comando__centro">
        {phase === 'postInstall' ? <Steps steps={steps} /> : <Instruments phase={phase} progress={progress} size={state.size} />}
        <ProgressTimeline fraction={fraction} indeterminate={phase === 'resolving'} label={`Progresso: ${PHASE_LABEL[phase]}`} />
      </div>

      <div className="comando__acoes">
        <MainAction state={state} />
        <SecondaryAction phase={phase} />
      </div>
    </section>
  )
}
