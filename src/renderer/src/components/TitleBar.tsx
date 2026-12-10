import { Minus, Settings2, Square, X } from 'lucide-react'
import { useLauncher, useT } from '../store/launcher'
import logoContorno from '../assets/img/logo-vi-contorno.png'

export function TitleBar(): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const setDrawer = useLauncher((s) => s.setDrawer)
  const name = useLauncher((s) => s.state?.gameName)
  const t = useT()
  return (
    <header className="barra-titulo">
      <div className="barra-titulo__arrasto" onDoubleClick={() => void act('window:maximize')}>
        <img className="barra-titulo__logo" src={logoContorno} alt="" width={27} height={18} />
        {name && <span className="barra-titulo__nome">{name}</span>}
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
