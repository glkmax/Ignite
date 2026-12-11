import { useState } from 'react'
import { ShieldCheck, Wrench, X } from 'lucide-react'
import { formatBytes } from '@shared/format'
import type { LauncherState, VerifyResult } from '@shared/ipc'
import { useLauncher, useT } from '../store/launcher'

function hasProblems(r: VerifyResult): boolean {
  return r.damaged > 0 || r.missing > 0
}

function RepairButton({ result, className }: { result: VerifyResult; className: string }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT().launcher
  return (
    <button className={className} onClick={() => void act('game:repair')}>
      <Wrench size={16} strokeWidth={2} aria-hidden="true" /> {t.repair(formatBytes(result.repairBytes))}
    </button>
  )
}

/** Aviso na moldura com o resultado da última verificação (o jogador vê sem abrir os Ajustes). */
export function VerifyNotice({ state }: { state: LauncherState }): React.JSX.Element | null {
  const t = useT().launcher
  const [dismissed, setDismissed] = useState<number | null>(null)
  const r = state.verify.result
  if (state.phase !== 'ready' || !r || dismissed === r.checkedAt) return null
  const bad = hasProblems(r)
  return (
    <p className={bad ? 'aviso aviso--verificacao' : 'aviso aviso--verificacao aviso--ok'} role={bad ? 'alert' : 'status'}>
      <span>{bad ? t.verifyBad(r.damaged, r.missing) : t.verifyOk(r.files)}</span>
      {bad && <RepairButton result={r} className="botao-texto botao-texto--colado" />}
      <button className="botao-texto botao-texto--colado" aria-label={t.dismiss} title={t.dismiss} onClick={() => setDismissed(r.checkedAt)}>
        <X size={16} strokeWidth={2} aria-hidden="true" />
      </button>
    </p>
  )
}

/** Ajustes: "Verificar arquivos", o resultado e o reparo. */
export function VerifySection({ state }: { state: LauncherState }): React.JSX.Element | null {
  const act = useLauncher((s) => s.act)
  const setDrawer = useLauncher((s) => s.setDrawer)
  const t = useT().launcher
  const { available, result } = state.verify
  if (!available || (state.phase !== 'ready' && state.phase !== 'verifying')) return null
  const checking = state.phase === 'verifying'
  return (
    <>
      <div className="gaveta__linha">
        <button
          className="botao"
          disabled={checking}
          onClick={() => {
            // a barra de comando mostra o andamento: fecha a gaveta para ela aparecer
            setDrawer(false)
            void act('game:verify')
          }}
        >
          <ShieldCheck size={16} strokeWidth={2} aria-hidden="true" /> {checking ? t.checking : t.verifyFiles}
        </button>
        {result && hasProblems(result) && !checking && <RepairButton result={result} className="botao-texto" />}
      </div>
      {result && !checking ? (
        <>
          <p className="nota" data-erro={hasProblems(result) || undefined}>
            {hasProblems(result) ? t.verifyBad(result.damaged, result.missing) : t.verifyOk(result.files)}
          </p>
          {result.sample.length > 0 && (
            <ul className="nota verificacao__lista">
              {result.sample.map((p) => (
                <li key={p} className="caminho" title={p}>
                  {p}
                </li>
              ))}
            </ul>
          )}
          {result.skipped > 0 && <p className="nota">{t.verifySkipped(result.skipped)}</p>}
          {hasProblems(result) && <p className="nota">{t.repairNote}</p>}
        </>
      ) : (
        <p className="nota">{t.verifyNote}</p>
      )}
    </>
  )
}
