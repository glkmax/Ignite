/** Tamanho da janela ao abrir, conforme a área livre da tela (sem a barra de tarefas), em pixels da tela já com a escala do Windows. */

export interface Size {
  width: number
  height: number
}

/** O tamanho de antes: o menor em que o layout ainda cabe. */
export const MIN_SIZE: Size = { width: 1280, height: 720 }
/** O que a janela quer ter: em Full HD (100%) abre assim. */
export const WANTED_SIZE: Size = { width: 1480, height: 860 }
/** Parte da área livre que a janela pode ocupar ao abrir. */
const FILL = 0.92

/**
 * O tamanho desejado, reduzido na mesma proporção até caber em 92% da área livre, mas nunca menor que
 * o de antes (1280x720). Numa tela menor que isso, a própria área livre.
 */
export function initialWindowSize(work: Size): Size {
  const fit = Math.min(1, (work.width * FILL) / WANTED_SIZE.width, (work.height * FILL) / WANTED_SIZE.height)
  const width = Math.max(MIN_SIZE.width, Math.round(WANTED_SIZE.width * fit))
  const height = Math.max(MIN_SIZE.height, Math.round(WANTED_SIZE.height * fit))
  return { width: Math.min(width, work.width), height: Math.min(height, work.height) }
}
