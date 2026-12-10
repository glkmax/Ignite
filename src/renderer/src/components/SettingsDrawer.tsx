import { useEffect, useRef } from 'react'
import { ExternalLink, FolderOpen, Unlink, X } from 'lucide-react'
import type { LauncherState } from '@shared/ipc'
import { useLauncher } from '../store/launcher'

const LIMITS: { kib: number; label: string }[] = [
  { kib: 0, label: 'Sem limite' },
  { kib: 1024, label: '1 MB/s' },
  { kib: 5 * 1024, label: '5 MB/s' },
  { kib: 10 * 1024, label: '10 MB/s' },
  { kib: 25 * 1024, label: '25 MB/s' },
  { kib: 50 * 1024, label: '50 MB/s' }
]

export function SettingsDrawer({ state }: { state: LauncherState }): React.JSX.Element {
  const open = useLauncher((s) => s.drawerOpen)
  const setDrawer = useLauncher((s) => s.setDrawer)
  const act = useLauncher((s) => s.act)
  const closeRef = useRef<HTMLButtonElement>(null)
  const canChangeDir = state.phase === 'idle' || state.phase === 'unconfigured'
  const anyPortInstalled = state.providers.list.some((p) => p.installed)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setDrawer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setDrawer])

  return (
    <>
      {/* escrim é só atalho de mouse; teclado fecha por Esc e pelo botão X (focado ao abrir) */}
      <div className="escrim" data-aberta={open || undefined} onClick={() => setDrawer(false)} aria-hidden="true" />
      <aside className="gaveta" data-aberta={open || undefined} aria-label="Configurações" aria-hidden={!open} inert={!open}>
        <header className="gaveta__topo">
          <h2 className="gaveta__titulo">
            Ajustes
          </h2>
          <button ref={closeRef} className="botao-janela" aria-label="Fechar configurações" onClick={() => setDrawer(false)}>
            <X size={16} strokeWidth={1.75} />
          </button>
        </header>

        <section className="gaveta__grupo">
          <span className="rotulo">Pasta de instalação</span>
          <p className="caminho" title={state.installDir}>
            {state.installDir}
          </p>
          <div className="gaveta__linha">
            <button className="botao" disabled={!canChangeDir} onClick={() => void act('download:chooseDir')}>
              Alterar pasta
            </button>
            <button className="botao-texto" onClick={() => void act('game:openFolder')}>
              <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Abrir
            </button>
          </div>
          {state.phase === 'ready' ? (
            <>
              <button className="botao-texto botao-texto--colado" onClick={() => void act('game:forget')}>
                <Unlink size={16} strokeWidth={2} aria-hidden="true" /> Esquecer esta instalação
              </button>
              <p className="nota">Não apaga nenhum arquivo; o launcher volta para Instalar.</p>
            </>
          ) : (
            !canChangeDir && <p className="nota">A pasta só muda antes de começar o download.</p>
          )}
        </section>

        {state.providers.list.length > 0 && (
          <section className="gaveta__grupo">
            <span className="rotulo">Pasta dos ports</span>
            <p className="caminho" title={state.providers.portsDir}>
              {state.providers.portsDir}
            </p>
            <div className="gaveta__linha">
              <button className="botao" disabled={anyPortInstalled} onClick={() => void act('ports:chooseDir')}>
                Alterar pasta
              </button>
              <button className="botao-texto" onClick={() => void act('ports:openDir')}>
                <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> Abrir
              </button>
            </div>
            <p className="nota">
              {anyPortInstalled
                ? 'Para trocar, remova os providers instalados.'
                : state.providers.portsDirChosen
                  ? 'Cada provider fica numa subpasta com o nome dele.'
                  : 'Padrão: pasta "ports" ao lado do launcher. Pergunta antes do primeiro Instalar.'}
            </p>
          </section>
        )}

        <section className="gaveta__grupo">
          <label className="rotulo" htmlFor="limite">
            Limite de download
          </label>
          <select
            id="limite"
            className="campo"
            value={state.speedLimitKiB}
            onChange={(e) => void act('download:setSpeedLimit', Number(e.target.value))}
          >
            {LIMITS.some((l) => l.kib === state.speedLimitKiB) ? null : <option value={state.speedLimitKiB}>{state.speedLimitKiB} KB/s</option>}
            {LIMITS.map((l) => (
              <option key={l.kib} value={l.kib}>
                {l.label}
              </option>
            ))}
          </select>
          <p className="nota">Vale na hora, inclusive com o download em andamento.</p>
        </section>

        <section className="gaveta__grupo gaveta__grupo--rodape">
          <span className="rotulo">Créditos</span>
          {state.videoCredit.url ? (
            <button className="botao-texto" onClick={() => void act('shell:openCredit')}>
              {state.videoCredit.label} <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            <p className="nota">{state.videoCredit.label}</p>
          )}
          <p className="nota">Download por aria2 (GPLv2), executado como processo separado.</p>
        </section>
      </aside>
    </>
  )
}
