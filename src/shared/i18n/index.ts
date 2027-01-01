/**
 * i18n sem biblioteca: um dicionário por idioma, com o inglês como referência de formato.
 * Cada área tem um arquivo em messages/ com `en` e `ptBR: typeof en` lado a lado — o TypeScript
 * recusa chave faltando ou com parâmetros diferentes. Texto com variável é função: `t().x.saved(tag)`.
 *
 * Main: `t()` (idioma definido no boot). Renderer: `useT()` (re-renderiza quando o idioma muda).
 */
import * as common from './messages/common'
import * as app from './messages/app'
import * as providers from './messages/providers'
import * as launcher from './messages/launcher'
import * as portsMain from './messages/portsMain'
import * as portsConfig from './messages/portsConfig'
import * as download from './messages/download'
import * as update from './messages/update'
import * as servers from './messages/servers'
import { getLocale, type Locale } from './locale'

export * from './locale'

const en = {
  common: common.en,
  app: app.en,
  providers: providers.en,
  launcher: launcher.en,
  portsMain: portsMain.en,
  portsConfig: portsConfig.en,
  download: download.en,
  update: update.en,
  servers: servers.en
}

export type Messages = typeof en

const ptBR: Messages = {
  common: common.ptBR,
  app: app.ptBR,
  providers: providers.ptBR,
  launcher: launcher.ptBR,
  portsMain: portsMain.ptBR,
  portsConfig: portsConfig.ptBR,
  download: download.ptBR,
  update: update.ptBR,
  servers: servers.ptBR
}

export const messages: Record<Locale, Messages> = { en, 'pt-BR': ptBR }

/** Textos no idioma atual. */
export function t(): Messages {
  return messages[getLocale()]
}
