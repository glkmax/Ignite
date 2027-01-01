import { useEffect } from 'react'
import { DownloadView } from './components/DownloadView'
import { ProvidersPanel } from './components/ProvidersPanel'
import { ServersPanel } from './components/ServersPanel'
import { SettingsDrawer } from './components/SettingsDrawer'
import { SupportPopup } from './components/SupportPopup'
import { TitleBar } from './components/TitleBar'
import { UpdateNotice } from './components/UpdateSection'
import { VerifyNotice } from './components/VerifyFiles'
import { connectLauncher, useLauncher } from './store/launcher'

export function App(): React.JSX.Element {
  const state = useLauncher((s) => s.state)
  const actionError = useLauncher((s) => s.actionError)
  const screen = useLauncher((s) => s.screen)

  useEffect(() => connectLauncher(), [])
  // servers need the game too: both screens come once it is ready
  const ports = state?.phase === 'ready' && state.providers.list.length > 0
  const problems = [state?.planProblem, state?.providers.configError, actionError].filter(Boolean)

  return (
    <div className="palco" data-fase={state?.phase}>
      <TitleBar screens={ports} />
      {state && (
        <>
          <main className="cena">
            <div className="notices">
              {problems.map((text) => (
                <p key={text} className="aviso" role="alert">
                  {text}
                </p>
              ))}
              <UpdateNotice state={state} />
              <VerifyNotice state={state} />
            </div>
            {!ports ? <DownloadView state={state} /> : screen === 'servers' ? <ServersPanel /> : <ProvidersPanel state={state} />}
          </main>
          <SettingsDrawer state={state} />
          {state.supportPopup && <SupportPopup />}
        </>
      )}
    </div>
  )
}
