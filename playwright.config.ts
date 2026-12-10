import { defineConfig } from '@playwright/test'

// os testes de tela conferem textos em português: finge um Windows do Brasil (o teste de idioma troca)
process.env.LAUNCHER_SYSTEM_LOCALE ??= 'pt-BR'
// o convite de apoio abre por cima de tudo: desligado, salvo no teste dele
process.env.LAUNCHER_NO_SUPPORT_POPUP ??= '1'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: 'list'
})
