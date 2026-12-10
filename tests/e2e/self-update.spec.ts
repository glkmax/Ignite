import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

/**
 * Auto update do launcher contra um GitHub simulado: acha a v0.2.0, baixa o zip, confere o SHA-256,
 * mostra "Reiniciar e atualizar" e, ao clicar, o launcher fecha e a pasta dele recebe os arquivos
 * novos sem perder data\.
 */
const root = mkdtempSync(join(tmpdir(), 'ignite-update-'))
const pkg = join(root, 'pkg')
mkdirSync(join(pkg, 'resources'), { recursive: true })
writeFileSync(join(pkg, 'IgniteLauncher.exe'), 'exe 0.2.0')
writeFileSync(join(pkg, 'resources', 'versao.txt'), '0.2.0')
const zipName = 'IgniteLauncher-0.2.0-win-x64.zip'
const zip = join(root, zipName)
// o electron-builder põe os arquivos direto na raiz do zip
execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', pkg, 'IgniteLauncher.exe', 'resources'])
const sha = createHash('sha256').update(readFileSync(zip)).digest('hex')

// pasta "instalada" do launcher (a que será atualizada)
const target = join(root, 'Ignite')
mkdirSync(join(target, 'data'), { recursive: true })
writeFileSync(join(target, 'IgniteLauncher.exe'), 'exe 0.1.0')
writeFileSync(join(target, 'data', 'launcher-state.json'), '{"fica":true}')

let base = ''
let server: Server
const pedidos: string[] = []
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? ''
    pedidos.push(url)
    if (url.startsWith('/repos/glkmax/Ignite/releases')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      const rel = (tag: string, pre: boolean, assets: object[]): object => ({
        tag_name: tag,
        name: tag,
        prerelease: pre,
        draft: false,
        published_at: '2026-12-10T00:00:00Z',
        body: '',
        html_url: `https://github.com/glkmax/Ignite/releases/tag/${tag}`,
        assets
      })
      return res.end(
        JSON.stringify([
          rel('v0.3.0-beta.1', true, [{ name: 'IgniteLauncher-0.3.0-beta.1-win-x64.zip', browser_download_url: `${base}/dl/nao-baixar.zip`, size: 1 }]),
          rel('v0.2.0', false, [
            { name: zipName, browser_download_url: `${base}/dl/${zipName}`, size: readFileSync(zip).length },
            { name: `${zipName}.sha256`, browser_download_url: `${base}/dl/${zipName}.sha256`, size: 90 }
          ]),
          rel('v0.1.0', false, [])
        ])
      )
    }
    if (url === `/dl/${zipName}`) return res.writeHead(200, { 'content-type': 'application/zip' }).end(readFileSync(zip))
    if (url === `/dl/${zipName}.sha256`) return res.writeHead(200).end(`${sha}  ${zipName}\n`)
    res.writeHead(404).end()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterAll(() => server.close())

test('auto update: baixa a versão nova e troca os arquivos ao reiniciar, sem mexer em data\\', async () => {
  const userData = join(target, 'data')
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: {
      ...process.env,
      LAUNCHER_SYSTEM_LOCALE: 'pt-BR',
      LAUNCHER_PROVIDERS_FILE: join(root, 'sem-providers.json'),
      LAUNCHER_INSTALL_FILE: join(root, 'sem-install.json'),
      LAUNCHER_GITHUB_API: base,
      LAUNCHER_SELF_UPDATE: '1',
      LAUNCHER_SELF_VERSION: '0.1.0',
      LAUNCHER_SELF_DIR: target,
      LAUNCHER_SELF_NO_RELAUNCH: '1'
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')

  await page.getByRole('button', { name: 'Configurações' }).click()
  const secao = page.locator('.gaveta section', { hasText: 'Atualizações do Ignite' })
  await expect(secao).toContainText('Versão 0.1.0')
  await secao.getByRole('button', { name: 'Procurar atualização' }).click()

  // baixou e conferiu: aviso na moldura e botão nos Ajustes (a pre-release 0.3.0 fica de fora)
  const aviso = page.locator('.aviso--update')
  await expect(aviso).toContainText('O Ignite 0.2.0 está pronto', { timeout: 20_000 })
  await expect(secao.getByRole('button', { name: 'Reiniciar e atualizar' })).toBeVisible()
  expect(pedidos).not.toContain('/dl/nao-baixar.zip')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: 'test-results/auto-update-pronto.png' })

  // reiniciar: o launcher fecha e o script troca os arquivos
  const closed = app.waitForEvent('close')
  await aviso.getByRole('button', { name: 'Reiniciar e atualizar' }).click()
  await closed
  const result = join(userData, 'update', 'result.json')
  await expect.poll(() => existsSync(result), { timeout: 30_000 }).toBe(true)
  expect(JSON.parse(readFileSync(result, 'utf8').replace(/^\uFEFF/, ''))).toMatchObject({ ok: true, from: '0.1.0', to: '0.2.0' })
  expect(readFileSync(join(target, 'IgniteLauncher.exe'), 'utf8')).toBe('exe 0.2.0')
  expect(readFileSync(join(target, 'resources', 'versao.txt'), 'utf8')).toBe('0.2.0')
  expect(readFileSync(join(target, 'data', 'launcher-state.json'), 'utf8')).toContain('"fica":true')

  // abrindo de novo (já na 0.2.0): mostra de onde veio e não oferece nada
  const app2 = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: {
      ...process.env,
      LAUNCHER_SYSTEM_LOCALE: 'pt-BR',
      LAUNCHER_PROVIDERS_FILE: join(root, 'sem-providers.json'),
      LAUNCHER_INSTALL_FILE: join(root, 'sem-install.json'),
      LAUNCHER_GITHUB_API: base,
      LAUNCHER_SELF_UPDATE: '1',
      LAUNCHER_SELF_VERSION: '0.2.0',
      LAUNCHER_SELF_DIR: target,
      LAUNCHER_SELF_NO_RELAUNCH: '1'
    } as Record<string, string>
  })
  const page2 = await app2.firstWindow()
  await page2.waitForSelector('.comando')
  await page2.getByRole('button', { name: 'Configurações' }).click()
  const secao2 = page2.locator('.gaveta section', { hasText: 'Atualizações do Ignite' })
  await expect(secao2).toContainText('Atualizado da 0.1.0 para a 0.2.0')
  await secao2.getByRole('button', { name: 'Procurar atualização' }).click()
  await expect(secao2).toContainText('Você está na versão mais nova', { timeout: 10_000 })
  await expect(page2.locator('.aviso--update')).toHaveCount(0)
  await app2.close()
})
