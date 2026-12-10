import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { isLocalePref, resolveLocale, setLocale, type Locale, type LocalePref } from '../shared/i18n'

/** Preferência de idioma em userData/idioma.json; 'auto' segue o Windows. */
const file = (): string => join(app.getPath('userData'), 'idioma.json')

let pref: LocalePref = 'auto'

/** Idioma do sistema: só o que o Windows informa (idiomas preferidos e região). */
export function systemLocale(): Locale {
  // testes e2e fixam o idioma (em dev) para não depender do Windows da máquina
  const forced = !app.isPackaged ? process.env.LAUNCHER_SYSTEM_LOCALE : undefined
  if (forced) return resolveLocale('auto', [forced], forced.split('-')[1] ?? '')
  return resolveLocale('auto', app.getPreferredSystemLanguages(), app.getLocaleCountryCode())
}

/** Lê a preferência e define o idioma do processo. Chamar depois do app pronto. */
export function initLocale(): Locale {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as { locale?: unknown }
    if (isLocalePref(raw.locale)) pref = raw.locale
  } catch {
    // sem arquivo = automático
  }
  return apply()
}

export function setLocalePref(next: LocalePref): Locale {
  pref = next
  try {
    writeFileSync(file(), JSON.stringify({ locale: next }))
  } catch {
    // não gravou: vale só até fechar
  }
  return apply()
}

function apply(): Locale {
  const locale = pref === 'auto' ? systemLocale() : pref
  setLocale(locale)
  return locale
}

export function localeState(): { locale: Locale; localePref: LocalePref; systemLocale: Locale } {
  return { locale: pref === 'auto' ? systemLocale() : pref, localePref: pref, systemLocale: systemLocale() }
}
