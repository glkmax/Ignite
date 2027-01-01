import { Minus, Settings2, Square, X } from 'lucide-react'
import { useLauncher, useT } from '../store/launcher'
import { Mark } from './Mark'

const SCREENS = ['ports', 'servers'] as const

function Screens(): React.JSX.Element {
  const screen = useLauncher((s) => s.screen)
  const setScreen = useLauncher((s) => s.setScreen)
  const t = useT().servers
  return (
    <nav className="screens" aria-label={t.screens}>
      {SCREENS.map((id) => (
        <button key={id} className="screens__item" aria-current={screen === id ? 'page' : undefined} onClick={() => setScreen(id)}>
          {id === 'ports' ? t.ports : t.title}
        </button>
      ))}
    </nav>
  )
}

/** `screens`: shows the choice between ports and servers. */
export function TitleBar({ screens }: { screens: boolean }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const setDrawer = useLauncher((s) => s.setDrawer)
  const name = useLauncher((s) => s.state?.gameName)
  const t = useT()
  return (
    <header className="barra-titulo">
      <div className="barra-titulo__arrasto" onDoubleClick={() => void act('window:maximize')}>
        <Mark height={14} />
        {name && <span className="barra-titulo__nome">{name}</span>}
        {screens && <Screens />}
      </div>
      <div className="barra-titulo__botoes">
        <button className="botao-janela" aria-label={t.launcher.settings} title={t.launcher.settings} onClick={() => setDrawer(true)}>
          <Settings2 size={16} strokeWidth={1.75} />
        </button>
        <button className="botao-janela" aria-label={t.launcher.minimize} title={t.launcher.minimize} onClick={() => void act('window:minimize')}>
          <Minus size={16} strokeWidth={1.75} />
        </button>
        <button className="botao-janela" aria-label={t.launcher.maximize} title={t.launcher.maximize} onClick={() => void act('window:maximize')}>
          <Square size={14} strokeWidth={1.75} />
        </button>
        <button className="botao-janela botao-janela--fechar" aria-label={t.launcher.close} title={t.launcher.close} onClick={() => void act('window:close')}>
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  )
}
