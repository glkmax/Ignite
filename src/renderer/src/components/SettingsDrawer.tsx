import { useEffect, useRef } from 'react'
import { ExternalLink, FolderOpen, Unlink, X } from 'lucide-react'
import { isLocalePref, LOCALES } from '@shared/i18n'
import type { LauncherState } from '@shared/ipc'
import { useLauncher, useT } from '../store/launcher'
import { SpeedLimitSelect } from './SpeedLimitSelect'
import { UpdateSection } from './UpdateSection'
import { VerifySection } from './VerifyFiles'

/** O alvo da tecla está num select com a lista aberta? */
function inOpenSelect(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  try {
    return target.closest('select')?.matches(':open') ?? false
  } catch {
    return false // Chromium sem :open: a lista é a do sistema e a tecla nem chega aqui
  }
}

export function SettingsDrawer({ state }: { state: LauncherState }): React.JSX.Element {
  const open = useLauncher((s) => s.drawerOpen)
  const setDrawer = useLauncher((s) => s.setDrawer)
  const act = useLauncher((s) => s.act)
  const closeRef = useRef<HTMLButtonElement>(null)
  const canChangeDir = state.phase === 'idle' || state.phase === 'unconfigured'
  const anyPortInstalled = state.providers.list.some((p) => p.installed)
  const t = useT()

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      // Esc com a lista de um select aberta fecha só a lista (appearance: base-select manda a tecla à página)
      if (e.key === 'Escape' && !inOpenSelect(e.target)) setDrawer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setDrawer])

  return (
    <>
      {/* escrim é só atalho de mouse; teclado fecha por Esc e pelo botão X (focado ao abrir) */}
      <div className="escrim" data-aberta={open || undefined} onClick={() => setDrawer(false)} aria-hidden="true" />
      <aside className="gaveta" data-aberta={open || undefined} aria-label={t.launcher.settings} aria-hidden={!open} inert={!open}>
        <header className="gaveta__topo">
          <h2 className="gaveta__titulo">
            {t.launcher.settingsTitle}
          </h2>
          <button ref={closeRef} className="botao-janela" aria-label={t.launcher.closeSettings} onClick={() => setDrawer(false)}>
            <X size={16} strokeWidth={1.75} />
          </button>
        </header>

        <section className="gaveta__grupo">
          <span className="rotulo">{t.launcher.installFolder}</span>
          <p className="caminho" title={state.installDir}>
            {state.installDir}
          </p>
          <div className="gaveta__linha">
            <button className="botao" disabled={!canChangeDir} onClick={() => void act('download:chooseDir')}>
              {t.launcher.changeFolder}
            </button>
            <button className="botao-texto" onClick={() => void act('game:openFolder')}>
              <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.open}
            </button>
          </div>
          {state.phase === 'ready' ? (
            <>
              <button className="botao-texto botao-texto--colado" onClick={() => void act('game:forget')}>
                <Unlink size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.forgetInstall}
              </button>
              <p className="nota">{t.launcher.forgetNote}</p>
            </>
          ) : (
            !canChangeDir && <p className="nota">{t.launcher.folderLockedNote}</p>
          )}
          <VerifySection state={state} />
        </section>

        {state.providers.list.length > 0 && (
          <section className="gaveta__grupo">
            <span className="rotulo">{t.launcher.portsFolder}</span>
            <p className="caminho" title={state.providers.portsDir}>
              {state.providers.portsDir}
            </p>
            <div className="gaveta__linha">
              <button className="botao" disabled={anyPortInstalled} onClick={() => void act('ports:chooseDir')}>
                {t.launcher.changeFolder}
              </button>
              <button className="botao-texto" onClick={() => void act('ports:openDir')}>
                <FolderOpen size={16} strokeWidth={2} aria-hidden="true" /> {t.launcher.open}
              </button>
            </div>
            <p className="nota">
              {anyPortInstalled
                ? t.launcher.portsFolderLocked
                : state.providers.portsDirChosen
                  ? t.launcher.portsFolderSubdirs
                  : t.launcher.portsFolderDefault}
            </p>
          </section>
        )}

        <section className="gaveta__grupo">
          <label className="rotulo" htmlFor="limite">
            {t.launcher.speedLimit}
          </label>
          <SpeedLimitSelect id="limite" value={state.speedLimitKiB} />
          <p className="nota">{t.launcher.speedLimitNote}</p>
        </section>

        <section className="gaveta__grupo">
          <label className="caixa">
            <input type="checkbox" checked={state.closeOnPlay} onChange={(e) => void act('settings:setCloseOnPlay', e.target.checked)} />
            {t.launcher.closeOnPlay}
          </label>
          <p className="nota">{t.launcher.closeOnPlayNote}</p>
        </section>

        <section className="gaveta__grupo">
          <label className="caixa">
            <input type="checkbox" checked={state.forceAddons} onChange={(e) => void act('settings:setForceAddons', e.target.checked)} />
            {t.launcher.forceAddons}
          </label>
          <p className="nota">{t.launcher.forceAddonsNote}</p>
        </section>

        <section className="gaveta__grupo">
          <label className="rotulo" htmlFor="idioma">
            {t.common.languageLabel}
          </label>
          <select
            id="idioma"
            className="campo"
            value={state.localePref}
            onChange={(e) => {
              if (isLocalePref(e.target.value)) void act('settings:setLocale', e.target.value)
            }}
          >
            <option value="auto" data-padrao="">
              {t.common.languageAuto(t.common.languageNames[state.systemLocale])}
            </option>
            <hr />
            {LOCALES.map((l) => (
              <option key={l} value={l} lang={l}>
                {t.common.languageNames[l]}
              </option>
            ))}
          </select>
          <p className="nota">{t.common.languageNote}</p>
        </section>

        <UpdateSection state={state} />

        <section className="gaveta__grupo gaveta__grupo--rodape">
          <span className="rotulo">{t.launcher.credits}</span>
          {state.videoCredit.url ? (
            <button className="botao-texto" onClick={() => void act('shell:openCredit')}>
              {state.videoCredit.label} <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            <p className="nota">{state.videoCredit.label}</p>
          )}
          <p className="nota">{t.launcher.aria2Note}</p>
          <button className="botao-texto" onClick={() => void act('shell:openLink', 'https://buymeacoffee.com/ignite.vi')}>
            {t.launcher.supportLink} <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        </section>
      </aside>
    </>
  )
}
