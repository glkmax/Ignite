import { execSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * Download real pela rede com o magnet de teste (Sintel, domínio público).
 * Só roda com LAUNCHER_E2E_NET=1 (depende de internet e de pares no torrent).
 */
test.skip(process.env.LAUNCHER_E2E_NET !== '1', 'defina LAUNCHER_E2E_NET=1 para rodar o download real')
test.setTimeout(14 * 60_000)

const userData = mkdtempSync(join(tmpdir(), 'launcher-net-ud-'))
const installDir = mkdtempSync(join(tmpdir(), 'launcher-net-dir-'))

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: { ...process.env, LAUNCHER_TEST_MAGNET: '1', LAUNCHER_INSTALL_DIR: installDir } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  return { app, page }
}

const phase = (page: Page): Promise<string | null> => page.locator('.palco').getAttribute('data-fase')

function aria2Running(): boolean {
  try {
    return execSync('tasklist /FI "IMAGENAME eq aria2c.exe" /NH').toString().includes('aria2c.exe')
  } catch {
    return false
  }
}

test('baixa, pausa, fecha, reabre, retoma e conclui', async () => {
  // 1. começa
  let { app, page } = await launch()
  await page.getByRole('button', { name: /Instalar/ }).click()
  await expect.poll(() => phase(page), { timeout: 120_000 }).toBe('downloading')
  // espera bytes de verdade (o enxame pode levar ~1 min para aparecer)
  await expect(page.locator('.subtitulo')).toHaveText(/^[1-9][\d,]* (KB|MB) de .* baixados\.$/, { timeout: 4 * 60_000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/downloading.png' })

  // 2. pausa
  await page.getByRole('button', { name: /Pausar/ }).click()
  await expect(page.getByRole('button', { name: /Retomar/ })).toBeVisible()
  const pausedText = await page.locator('.subtitulo').textContent()
  await page.screenshot({ path: 'test-results/paused.png' })
  console.log('pausado:', pausedText)

  // 3. fecha: aria2 tem que sair junto
  await app.close()
  await expect.poll(aria2Running, { timeout: 10_000 }).toBe(false)
  console.log('arquivos após fechar:', readdirSync(installDir))

  // 4. reabre: continua pausado e lembra o que já baixou
  ;({ app, page } = await launch())
  await expect(page.getByRole('button', { name: /Retomar/ })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.subtitulo')).toHaveText(/^Pausado em [1-9]/)
  console.log('reaberto:', await page.locator('.subtitulo').textContent())

  // 5. retoma e fecha COM o download andando: ao reabrir não pode baixar sozinho
  await page.getByRole('button', { name: /Retomar/ }).click()
  await expect.poll(() => phase(page), { timeout: 30_000 }).toMatch(/downloading|resolving/)
  await app.close()
  await expect.poll(aria2Running, { timeout: 10_000 }).toBe(false)
  ;({ app, page } = await launch())
  await expect(page.getByRole('button', { name: /Retomar/ })).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(3000)
  expect(await phase(page)).toBe('paused')

  // 6. retoma até o fim
  await page.getByRole('button', { name: /Retomar/ }).click()
  await expect.poll(() => phase(page), { timeout: 6 * 60_000, intervals: [2000] }).toBe('ready')
  await page.screenshot({ path: 'test-results/ready.png' })

  // sem seed: o aria2 já foi encerrado depois do fim
  await expect.poll(aria2Running, { timeout: 10_000 }).toBe(false)
  expect(existsSync(join(installDir, 'Sintel'))).toBe(true)
  await app.close()
})
