import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

/** Windows fingido (LAUNCHER_SYSTEM_LOCALE) e userData fixo entre aberturas, para ver a escolha gravada. */
async function launch(userData: string, systemLocale: string) {
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: {
      ...process.env,
      LAUNCHER_SYSTEM_LOCALE: systemLocale,
      LAUNCHER_TEST_MAGNET: '1',
      LAUNCHER_PROVIDERS_FILE: join(userData, 'sem-providers.json'),
      LAUNCHER_GITHUB_API: 'http://127.0.0.1:9'
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  return { app, page }
}

test('idioma: inglês fora do Brasil, pt-BR no Brasil, escolha nos Ajustes fica gravada', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))

  // Windows dos EUA: tudo em inglês
  let { app, page } = await launch(userData, 'en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.subtitulo')).toContainText('Ready to install')
  await expect(page.locator('.cta')).toContainText('Install')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.locator('#idioma')).toHaveValue('auto')
  await expect(page.locator('#idioma option[value="auto"]')).toHaveText('Automatic (English)')
  await page.waitForTimeout(500) // gaveta termina de entrar
  await page.screenshot({ path: 'test-results/idioma-en.png' })

  // troca para português na hora, sem reiniciar
  await page.locator('#idioma').selectOption('pt-BR')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.locator('.subtitulo')).toContainText('Pronto para instalar')
  await expect(page.locator('.gaveta__titulo')).toHaveText('Ajustes')
  await app.close()

  // abre de novo, ainda num Windows dos EUA: a escolha vale
  ;({ app, page } = await launch(userData, 'en-US'))
  await expect(page.locator('.subtitulo')).toContainText('Pronto para instalar')
  await page.getByRole('button', { name: 'Configurações' }).click()
  await page.locator('#idioma').selectOption('auto')
  await expect(page.locator('.subtitulo')).toContainText('Ready to install')
  await app.close()

  // Windows do Brasil, automático: português
  ;({ app, page } = await launch(userData, 'pt-BR'))
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.locator('.subtitulo')).toContainText('Pronto para instalar')
  await app.close()
})
