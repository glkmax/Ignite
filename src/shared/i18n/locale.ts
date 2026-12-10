/**
 * Idioma atual do processo (main ou renderer). Fica num módulo próprio para os formatadores
 * (format.ts) e os dicionários lerem sem receber o idioma por parâmetro.
 */
export type Locale = 'en' | 'pt-BR'
/** escolha da pessoa nos Ajustes; 'auto' = segue o sistema */
export type LocalePref = 'auto' | Locale

export const LOCALES: readonly Locale[] = ['en', 'pt-BR']

let current: Locale = 'en'

export function getLocale(): Locale {
  return current
}

export function setLocale(locale: Locale): void {
  current = locale
}

export function isLocalePref(v: unknown): v is LocalePref {
  return v === 'auto' || LOCALES.includes(v as Locale)
}

/**
 * Inglês por padrão; português do Brasil quando o sistema é do Brasil: região BR, ou o primeiro idioma
 * do Windows é português (pt-BR, ou pt-PT: o português mais próximo que temos).
 */
export function resolveLocale(pref: LocalePref, systemLanguages: readonly string[], countryCode: string): Locale {
  if (pref !== 'auto') return pref
  if (countryCode.toUpperCase() === 'BR') return 'pt-BR'
  const first = (systemLanguages[0] ?? '').toLowerCase()
  return first === 'pt' || first.startsWith('pt-') ? 'pt-BR' : 'en'
}
