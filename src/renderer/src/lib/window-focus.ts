/**
 * Marca o <html> com data-foco enquanto a janela está à vista e com foco.
 * O CSS só roda as animações de enfeite (o pulso do Jogar) com essa marca: sem foco, atrás do
 * jogo ou de outra janela, o Windows não avisa que a janela está coberta (document.hidden segue
 * false), e uma animação infinita continuaria gastando CPU e GPU sem ninguém olhar.
 */
export function hasWindowFocus(doc: Document = document): boolean {
  return !doc.hidden && doc.hasFocus()
}

export function trackWindowFocus(win: Window = window): () => void {
  const doc = win.document
  const sync = (): void => {
    doc.documentElement.toggleAttribute('data-foco', hasWindowFocus(doc))
  }
  win.addEventListener('focus', sync)
  win.addEventListener('blur', sync)
  doc.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    win.removeEventListener('focus', sync)
    win.removeEventListener('blur', sync)
    doc.removeEventListener('visibilitychange', sync)
  }
}
