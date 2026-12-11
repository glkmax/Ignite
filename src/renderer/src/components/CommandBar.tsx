import { useEffect, useState } from 'react'
import { Check, Download, FolderOpen, FolderSearch, LoaderCircle, Pause, Play, RotateCcw, X } from 'lucide-react'
import { formatBytes, formatEta, formatPercent, formatSpeed } from '@shared/format'
import type { LauncherState, Phase, ProgressInfo, StepInfo } from '@shared/ipc'
import { useLauncher, useT } from '../store/launcher'
import { ProgressTimeline } from './ProgressTimeline'
import { SpeedLimitSelect } from './SpeedLimitSelect'
import { Tabular } from './Tabular'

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

function Instrument({ label, value, title, className }: { label: string; value: string; title?: string; className?: string }): React.JSX.Element {
  return (
    <div className={className ? `instrumento ${className}` : 'instrumento'} title={title}>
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

/** Enquanto há download por fazer, o limite aparece como 5º instrumento (o mesmo valor dos Ajustes). */
const LIMIT_PHASES: Phase[] = ['idle', 'resolving', 'downloading', 'paused', 'error']

function Instruments({ phase, progress, state }: { phase: Phase; progress: ProgressInfo | null; state: LauncherState }): React.JSX.Element {
  const active = phase === 'downloading' || phase === 'verifying'
  const started = progress !== null && progress.totalBytes > 0
  const withLimit = LIMIT_PHASES.includes(phase)
  const size = state.size
  const t = useT()
  return (
    <div className="instrumentos" data-com-limite={withLimit || undefined}>
      <Instrument label={t.launcher.speed} value={active && progress ? formatSpeed(progress.speed) : '—'} />
      <Instrument label={t.launcher.remaining} value={active && progress ? formatEta(progress.eta) : '—'} />
      {/* antes de baixar: o tamanho (estimado com ~, ou exato); depois: quanto já veio */}
      {started ? (
        // com o limite na linha, só o que já veio (o total fica no título e no percentual): cinco não cabem
        <Instrument
          label={phase === 'verifying' ? t.launcher.checked : t.launcher.downloaded}
          value={
            withLimit
              ? formatBytes(progress.completedBytes)
              : t.launcher.downloadedOf(formatBytes(progress.completedBytes), formatBytes(progress.totalBytes))
          }
          title={t.launcher.downloadedOf(formatBytes(progress.completedBytes), formatBytes(progress.totalBytes))}
        />
      ) : (
        <Instrument label={t.launcher.game} value={sizeText(size)} />
      )}
      <Instrument
        className="instrumento--conexoes"
        label={t.launcher.connections}
        value={phase === 'downloading' && progress ? `${progress.peers}` : '—'}
      />
      {withLimit && (
        <div className="instrumento">
          <label className="rotulo" htmlFor="limite-download">
            {t.launcher.limit}
          </label>
          <span className="instrumento__valor">
            <SpeedLimitSelect id="limite-download" value={state.speedLimitKiB} />
          </span>
        </div>
      )}
    </div>
  )
}

function Steps({ steps }: { steps: StepInfo[] }): React.JSX.Element {
  const t = useT()
  if (steps.length === 0) return <p className="passos__vazio">{t.launcher.checkingFiles}</p>
  return (
    <ol className="passos">
      {steps.map((s) => (
        <li key={s.id} className="passo" data-status={s.status}>
          <span className="passo__icone" aria-hidden="true">
            {s.status === 'done' ? <Check size={16} strokeWidth={2} /> : s.status === 'running' ? <LoaderCircle size={16} strokeWidth={2} className="girando" /> : null}
          </span>
          {s.label}
          {s.status === 'running' && s.searching && <span className="passo__pct">{t.launcher.searchingFiles}</span>}
          {s.status === 'running' && !s.searching && s.fraction !== undefined && <span className="num passo__pct">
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
  const t = useT()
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
        <button {...common} disabled title={t.launcher.unconfiguredTitle}>
          {t.launcher.unavailable}
        </button>
      )
    case 'idle':
      return (
        <button {...common} onClick={run(() => act('download:start'))}>
          <Download size={20} strokeWidth={2} aria-hidden="true" /> {t.launcher.install}
        </button>
      )
    case 'resolving':
    case 'downloading':
      return (
        <button {...common} onClick={run(() => act('download:pause'))}>
          <Pause size={20} strokeWidth={2} aria-hidden="true" /> {t.launcher.pause}
        </button>
      )
    case 'paused':
      return (
        <button {...common} onClick={run(() => act('download:resume'))}>
          <Play size={20} strokeWidth={2} aria-hidden="true" /> {t.launcher.resume}
        </button>
      )
    case 'postInstall':
      return (
        <button {...common} disabled>
          <LoaderCircle size={20} strokeWidth={2} className="girando" aria-hidden="true" /> {t.launcher.preparing}
        </button>
      )
    case 'verifying':
      return (
        <button {...common} disabled>
          <LoaderCircle size={20} strokeWidth={2} className="girando" aria-hidden="true" /> {t.launcher.checking}
        </button>
      )
    case 'ready':
      return (
        <button {...common} onClick={run(() => act('game:play'))}>
          <Play size={20} strokeWidth={2} aria-hidden="true" /> {t.launcher.play}
        </button>
      )
    case 'error':
      return (
        <button {...common} onClick={run(() => act('download:start'))}>
          <RotateCcw size={20} strokeWidth={2} aria-hidden="true" /> {t.launcher.retry}
        </button>
      )
  }
}

/** Cancelar apaga o que já foi baixado: pede um segundo clique em vez de abrir modal. */
function CancelButton({ destructive = true, label }: { destructive?: boolean; label?: string }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const [armed, setArmed] = useState(false)
  const t = useT()
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(timer)
  }, [armed])
  return (
    <button
      className="botao-texto"
      data-perigo={armed || undefined}
      onClick={() => {
        if (destructive && !armed) return setArmed(true)
        setArmed(false)
        void act('download:cancel')
      }}
    >
      <X size={16} strokeWidth={2} aria-hidden="true" />
      {armed ? t.launcher.cancelConfirm : (label ?? t.launcher.cancel)}
    </button>
  )
}

function SecondaryAction({ phase, repairing }: { phase: Phase; repairing: boolean }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const t = useT()
  if (phase === 'postInstall') return <CancelButton destructive={false} />
  if (phase === 'verifying')
    return (
      <button className="botao-texto" onClick={() => void act('game:verifyCancel')}>
        <X size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.stopCheck}
      </button>
    )
  // reparo: parar não apaga o jogo (só volta a rodar os passos de instalação)
  if (repairing && (phase === 'resolving' || phase === 'downloading' || phase === 'paused' || phase === 'error'))
    return <CancelButton destructive={false} label={t.launcher.stopRepair} />
  if (phase === 'resolving' || phase === 'downloading' || phase === 'paused' || phase === 'error') return <CancelButton />
  if (phase === 'ready')
    return (
      <button className="botao-texto" onClick={() => void act('game:openFolder')}>
        <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.openGameFolder}
      </button>
    )
  if (phase === 'idle' || phase === 'unconfigured')
    return (
      <button className="botao-texto" onClick={() => void act('game:locate')}>
        <FolderSearch size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.haveGame}
      </button>
    )
  return null
}

export function CommandBar({ state }: { state: LauncherState }): React.JSX.Element {
  const progress = useLauncher((s) => s.progress)
  const t = useT()
  const { phase, steps } = state
  const fraction = shownFraction(phase, progress, steps)
  const muted = phase === 'idle' || phase === 'unconfigured' || phase === 'resolving'

  return (
    <section className="comando" aria-label={t.launcher.commandAria}>
      <div className="comando__numero">
        <span className="rotulo" data-erro={phase === 'error' || undefined}>
          {t.launcher.phase[phase]}
        </span>
        <span className="numero-grande num" data-apagado={muted || undefined}>
          {phase === 'unconfigured' ? '—' : <Tabular text={formatPercent(fraction)} />}
          {phase !== 'unconfigured' && <span className="numero-grande__unidade">%</span>}
        </span>
      </div>

      <div className="comando__centro">
        {phase === 'postInstall' ? <Steps steps={steps} /> : <Instruments phase={phase} progress={progress} state={state} />}
        <ProgressTimeline fraction={fraction} indeterminate={phase === 'resolving'} label={t.launcher.progressAria(t.launcher.phase[phase])} />
      </div>

      <div className="comando__acoes">
        <MainAction state={state} />
        <SecondaryAction phase={phase} repairing={state.verify.repairing} />
      </div>
    </section>
  )
}
