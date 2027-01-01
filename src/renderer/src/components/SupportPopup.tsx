import { useEffect, useRef, useState } from 'react'
import { Coffee, X } from 'lucide-react'
import { useLauncher, useT } from '../store/launcher'

export const SUPPORT_URL = 'https://buymeacoffee.com/ignite.vi'

/**
 * Convite para apoiar o projeto: abre uma vez por abertura do launcher e fecha por Esc, X ou "Agora não".
 * "Não exibir mais" vale até o Ignite ser atualizado.
 */
export function SupportPopup(): React.JSX.Element | null {
  const [open, setOpen] = useState(true)
  const [hide, setHide] = useState(false)
  const act = useLauncher((s) => s.act)
  const ctaRef = useRef<HTMLButtonElement>(null)
  const t = useT()

  useEffect(() => {
    if (!open) return
    ctaRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!open) return null
  return (
    <div className="popup-escrim" onClick={() => setOpen(false)}>
      <div className="popup" role="dialog" aria-modal="true" aria-labelledby="popup-titulo" onClick={(e) => e.stopPropagation()}>
        <button className="botao-janela popup__fechar" aria-label={t.launcher.supportLater} onClick={() => setOpen(false)}>
          <X size={16} strokeWidth={1.75} />
        </button>
        <h2 id="popup-titulo" className="gaveta__titulo">
          {t.launcher.supportTitle}
        </h2>
        <p className="popup__texto">{t.launcher.supportBody}</p>
        <p className="nota popup__aviso">{t.launcher.disclaimer}</p>
        <div className="popup__acoes">
          <button
            ref={ctaRef}
            className="cta"
            onClick={() => {
              void act('shell:openLink', SUPPORT_URL)
              setOpen(false)
            }}
          >
            <Coffee size={18} strokeWidth={2} aria-hidden="true" /> {t.launcher.supportLink}
          </button>
          <button className="botao-texto" onClick={() => setOpen(false)}>
            {t.launcher.supportLater}
          </button>
        </div>
        <div>
          <label className="caixa">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => {
                setHide(e.target.checked)
                void act('settings:setSupportHidden', e.target.checked)
              }}
            />
            {t.launcher.supportHide}
          </label>
          <p className="nota">{t.launcher.supportHideNote}</p>
        </div>
      </div>
    </div>
  )
}
