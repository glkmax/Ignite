/** Textos gerais e de formatação (datas, tamanhos, tempo). */
export const en = {
  languageLabel: 'Language',
  languageAuto: (system: string) => `Automatic (${system})`,
  languageNames: { en: 'English', 'pt-BR': 'Português (Brasil)' } as Record<string, string>,
  languageNote: 'Automatic follows Windows: Portuguese on Brazilian systems, English everywhere else.',
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  date: (day: number, month: string, year: number) => `${month} ${day}, ${year}`,
  dateTime: (date: string, time: string) => `${date}, ${time}`,
  now: 'just now',
  minutesAgo: (n: number) => `${n} min ago`,
  hoursAgo: (n: number) => `${n} h ago`,
  yesterday: 'yesterday',
  daysAgo: (n: number) => `${n} days ago`,
  calculating: 'calculating'
}

export const ptBR: typeof en = {
  languageLabel: 'Idioma',
  languageAuto: (system: string) => `Automático (${system})`,
  languageNames: { en: 'English', 'pt-BR': 'Português (Brasil)' },
  languageNote: 'Automático segue o Windows: português em sistemas do Brasil, inglês nos outros.',
  months: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  date: (day: number, month: string, year: number) => `${day} ${month} ${year}`,
  dateTime: (date: string, time: string) => `${date} às ${time}`,
  now: 'agora',
  minutesAgo: (n: number) => `há ${n} min`,
  hoursAgo: (n: number) => `há ${n} h`,
  yesterday: 'ontem',
  daysAgo: (n: number) => `há ${n} dias`,
  calculating: 'calculando'
}
