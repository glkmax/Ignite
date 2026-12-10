/**
 * A GTA Art Deco não tem algarismos tabulares (o "1" tem metade da largura do "0"),
 * então um número que muda a cada segundo tremeria. Cada dígito ganha uma célula
 * de largura fixa (.dig, do tamanho do dígito mais largo); o resto do texto fica normal.
 */
export function Tabular({ text }: { text: string }): React.JSX.Element {
  const parts: React.ReactNode[] = []
  let run = ''
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      if (run) parts.push(run)
      run = ''
      parts.push(
        <span key={parts.length} className="dig">
          {ch}
        </span>
      )
    } else run += ch
  }
  if (run) parts.push(run)
  return <>{parts}</>
}
