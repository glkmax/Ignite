import type { Messages } from '@shared/i18n'
import { useLauncher, useT } from '../store/launcher'

/** Limites de download (KiB/s); 0 = sem limite, o padrão: baixa o mais rápido que a conexão deixar. */
const limits = (t: Messages): { kib: number; label: string }[] => [
  { kib: 0, label: t.launcher.noLimit },
  { kib: 1024, label: '1 MB/s' },
  { kib: 5 * 1024, label: '5 MB/s' },
  { kib: 10 * 1024, label: '10 MB/s' },
  { kib: 25 * 1024, label: '25 MB/s' },
  { kib: 50 * 1024, label: '50 MB/s' }
]

/** Limite de download: o mesmo valor nos Ajustes e na barra de download; vale na hora, inclusive baixando. */
export function SpeedLimitSelect({ id, value }: { id: string; value: number }): React.JSX.Element {
  const act = useLauncher((s) => s.act)
  const t = useT()
  const list = limits(t)
  return (
    <select id={id} className="campo" value={value} onChange={(e) => void act('download:setSpeedLimit', Number(e.target.value))}>
      {list.some((l) => l.kib === value) ? null : <option value={value}>{value} KB/s</option>}
      {list.map((l) => (
        <option key={l.kib} value={l.kib}>
          {l.label}
        </option>
      ))}
    </select>
  )
}
