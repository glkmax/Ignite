import { screen } from 'electron'
import type { MonitorSize } from './clancy'

/**
 * O tamanho do monitor em pixels de verdade, para a escolha "monitor" do Clancy (system.rs
 * monitor_resolution). O Electron não dá o nome do Windows (\\.\DISPLAY2) de cada tela: vale o principal,
 * como o Clancy faz quando não acha o monitor escolhido.
 */
export const electronMonitorSize: MonitorSize = () => {
  const d = screen.getPrimaryDisplay()
  return { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) }
}
