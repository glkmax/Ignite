import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { LauncherAPI } from '../../src/shared/ipc'

/** Servers screen against fake lists of the multiplayer mods. Nothing is really opened: shell only takes notes. */
const id = (c: string): string => `cta:${c.repeat(32)}`
const SERVERS = [
  { server_id: id('a'), name: 'Leonida Nights', description: 'Open world, cars and races. Everyone is welcome.', players: 41, max_players: 128, tags: ['freeroam', 'races', 'eu'] },
  { server_id: id('b'), name: '[PT-BR] Cidade São João RP', description: 'Roleplay em português, com empregos, polícia e casas.', players: 18, max_players: 64, tags: ['rp', 'pt-br'], whitelisted: true },
  { server_id: id('c'), name: 'Race Club', players: 32, max_players: 32, tags: ['races'] },
  {
    server_id: id('d'),
    name: 'A server with a very long name that goes on and on | Roleplay | Police | Gangs | Economy | Join us',
    description: 'A description that is also long. '.repeat(12),
    players: 0,
    max_players: 64,
    tags: ['roleplay', 'serious-rp', 'voice-and-text', 'english', 'custom-economy', 'mapname:Harbor']
  },
  ...[...'ef0123'].map((c, i) => ({ server_id: id(c), name: `Sandbox ${i + 1}`, players: 0, max_players: 16 })),
  { server_id: 'cta:broken', name: 'Broken id', players: 99, max_players: 99 }
]
const H = (c: string): string => c.repeat(64)
/** the other mods: empty unless a test fills them */
let others: Record<string, unknown> = {}
let body: () => { status: number; text: string }
let asked = 0
let server: Server
let base = ''

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const mod = req.url!.slice(1)
    if (mod !== 'americasm') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(others[mod] ?? { servers: [] }))
    asked++
    const { status, text } = body()
    res.writeHead(status, { 'content-type': 'application/json' }).end(text)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterAll(() => server.close())
test.beforeEach(() => {
  asked = 0
  others = {}
  body = () => ({ status: 200, text: JSON.stringify(SERVERS) })
})

/** Opens Ignite with the game and one port in place. `installed`: what Windows says about the links of the mods. */
async function launch(installed: boolean, locale = 'pt-BR'): Promise<{ app: ElectronApplication; page: Page; opened: () => Promise<string[]> }> {
  const root = mkdtempSync(join(tmpdir(), 'launcher-servers-'))
  const game = join(root, 'game')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const providers = join(root, 'providers.json')
  writeFileSync(providers, JSON.stringify({ providers: [{ id: 'p1', name: 'Port Um', repo: 'teste/p1', play: '{port}\\play.bat' }] }))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${join(root, 'data')}`],
    env: {
      ...process.env,
      LAUNCHER_SYSTEM_LOCALE: locale,
      LAUNCHER_PROVIDERS_FILE: providers,
      LAUNCHER_INSTALL_FILE: join(root, 'install.json'),
      LAUNCHER_GITHUB_API: 'http://127.0.0.1:9',
      LAUNCHER_NO_PORTWATCH: '1',
      LAUNCHER_SERVERS: base
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  await app.evaluate(
    ({ app, dialog, shell }, { game, exe }) => {
      const g = globalThis as unknown as { opened: string[] }
      g.opened = []
      shell.openExternal = async (url: string) => void g.opened.push(url)
      shell.openPath = async (path: string) => (g.opened.push(path), '')
      app.getApplicationInfoForProtocol = (async () => {
        if (!exe) throw new Error('no application')
        return { path: exe, name: 'AmericasM', icon: null }
      }) as unknown as typeof app.getApplicationInfoForProtocol
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [game] })) as unknown as typeof dialog.showOpenDialog
    },
    { game, exe: installed ? join(game, 'game_scarlett_master.exe') : '' }
  )
  await expect(page.locator('.screens')).toHaveCount(0) // before the game there is nothing to choose
  await page.getByRole('button', { name: /Já tenho o jogo|already have the game/ }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('ready')
  return { app, page, opened: () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened) }
}

test('servers: listed on demand, searched, and Join opens the link of the chosen one', async () => {
  const { app, page, opened } = await launch(true)
  await expect(page.locator('.provider')).toHaveCount(1)
  expect(asked).toBe(0) // nothing is fetched before the screen is opened

  await page.getByRole('button', { name: 'Servidores' }).click()
  const rows = page.locator('.provider')
  await expect(rows).toHaveCount(10)
  await expect(rows.first()).toContainText('Leonida Nights')
  await expect(rows.nth(1)).toContainText('32 de 32 · Cheio')
  await expect(rows.nth(2)).toContainText('Whitelist')
  await expect(page.locator('.ficha__nome')).toHaveText('Leonida Nights')
  await expect(page.locator('.fact').first()).toContainText('41 de 128')

  // search without accents, filter, and the chosen server keeps its page
  await page.keyboard.press('/')
  await page.getByRole('searchbox').fill('sao joao')
  await expect(rows).toHaveCount(1)
  await rows.first().click()
  await expect(page.locator('.ficha__nome')).toHaveText('[PT-BR] Cidade São João RP')
  await page.getByRole('searchbox').fill('nada disso')
  await expect(page.locator('.indice__vazio')).toHaveText('Nenhum servidor com "nada disso".')
  await page.getByRole('searchbox').press('Escape')
  await page.locator('.filtro', { hasText: 'Com jogadores' }).click()
  await expect(rows).toHaveCount(3)
  await page.locator('.filtro', { hasText: 'Todos' }).click()

  // back to the ports and here again: same list, same server, nothing new asked for
  await page.getByRole('button', { name: 'Ports' }).click()
  await expect(page.locator('.ficha__nome')).toHaveText('Port Um')
  await page.getByRole('button', { name: 'Servidores' }).click()
  await expect(page.locator('.ficha__nome')).toHaveText('[PT-BR] Cidade São João RP')
  expect(asked).toBe(1)

  // a refresh that fails says so and keeps the list; the next one works
  body = () => ({ status: 503, text: '' })
  await page.getByRole('button', { name: 'Atualizar lista' }).click()
  await expect(page.locator('.server__error')).toContainText('Não deu para ler a lista')
  await expect(rows).toHaveCount(10)
  await page.screenshot({ path: 'test-results/servers-error.png' })
  body = () => ({ status: 200, text: JSON.stringify(SERVERS) })
  await page.getByRole('button', { name: 'Atualizar lista' }).click()
  await expect(page.locator('.server__error')).toHaveCount(0)
  expect(asked).toBe(3)

  // an id that is not a server's is refused
  const refused = await page.evaluate(() => (window as unknown as { launcher: LauncherAPI }).launcher.invoke('servers:join', 'americasm:cta:x/../y'))
  expect(refused.ok).toBe(false)
  expect(await opened()).toEqual([])

  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect.poll(opened).toEqual([`americasm://connect/${id('b')}`])
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized())).toBe(true)
  await app.close()
})

for (const [locale, title, get, enter] of [
  ['en-US', 'Servers', 'Get AmericasM', 'Join'],
  ['pt-BR', 'Servidores', 'Obter AmericasM', 'Entrar']
] as const) {
  test(`servers: without AmericasM it offers its website and everything fits (${locale})`, async () => {
    const { app, page, opened } = await launch(false, locale)
    await page.getByRole('button', { name: title }).click()
    await expect(page.locator('.cta')).toHaveText(get)
    await expect(page.getByRole('button', { name: enter })).toHaveCount(0)
    for (const [w, h] of [
      [1024, 600],
      [1280, 720],
      [1920, 1080]
    ] as const) {
      await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), [w, h])
      for (const row of [0, 3]) {
        await page.locator('.provider').nth(row).click()
        await page.waitForTimeout(300)
        await page.screenshot({ path: `test-results/servers-${locale}-${w}-${row}.png` })
        const problems = await page.evaluate(() => {
          const out: string[] = []
          const doc = document.documentElement
          if (doc.scrollWidth > doc.clientWidth) out.push(`horizontal scroll ${doc.scrollWidth}>${doc.clientWidth}`)
          for (const el of document.querySelectorAll<HTMLElement>('.ficha, .cta, .indice__lista')) if (el.scrollWidth > el.clientWidth + 1) out.push(`overflow in .${el.className}`)
          for (const el of document.querySelectorAll<HTMLElement>('button:not([inert] *)')) {
            const r = el.getBoundingClientRect()
            if (r.width > 0 && el.closest('.gaveta') === null && (r.height < 40 || r.width < 40)) out.push(`small target: ${el.textContent || el.getAttribute('aria-label')}`)
          }
          return out
        })
        expect(problems).toEqual([])
      }
    }
    await page.locator('.cta').click()
    await expect.poll(opened).toEqual(['https://americasm.tech/download'])
    await app.close()
  })
}

test('servers: an empty list and a site that does not answer have their own message', async () => {
  body = () => ({ status: 500, text: '' })
  const { app, page } = await launch(true)
  await page.getByRole('button', { name: 'Servidores' }).click()
  await expect(page.locator('.server__none')).toContainText('Não deu para ler a lista')
  await page.screenshot({ path: 'test-results/servers-offline.png' })
  body = () => ({ status: 200, text: '[]' })
  await page.locator('.server__none').getByRole('button').click()
  await expect(page.locator('.server__none')).toContainText('Nenhum servidor aberto agora.')
  await app.close()
})

test('servers: the lists of every mod together, one at a time, each opened its own way', async () => {
  others = {
    fastermp: { servers: [{ name: 'Faster RP', join: '1.2.3.4:30120', key: H('a'), fingerprint: H('b'), players: Array(90).fill('x'), max_players: 1000, tags: ['build-219', 'roleplay'] }] },
    vimp: { servers: [{ name: 'VI Drug Wars', ip: '5.6.7.8', port: 7788, players: 50, max_players: 64, version: '0.4.0', locked: true }] },
    leonidamp: { servers: [{ name: 'Leonida Official', address: '9.9.9.9:49251', online: true, ageSeconds: 5, players: 0, maxPlayers: 60000, official: true, signIn: 'required', version: '0.16.2' }] }
  }
  const { app, page, opened } = await launch(true)
  // LeonidaMP has no link: its launcher is found by its folder
  const local = mkdtempSync(join(tmpdir(), 'launcher-local-'))
  mkdirSync(join(local, 'LeonidaMP Launcher'))
  const exe = join(local, 'LeonidaMP Launcher', 'LeonidaMP-Launcher.exe')
  writeFileSync(exe, '')
  await app.evaluate((_e, dir) => void (process.env.LOCALAPPDATA = dir), local)

  await page.getByRole('button', { name: 'Servidores' }).click()
  const rows = page.locator('.provider')
  await expect(rows).toHaveCount(13)
  await expect(rows.nth(0)).toContainText('Faster RP')
  await expect(rows.nth(0)).toContainText('FasterMP')
  await expect(rows.nth(1)).toContainText('50 de 64 · Com senha')
  await page.screenshot({ path: 'test-results/servers-mods.png' })
  const restore = (): Promise<void> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())

  const pick = page.getByLabel('Multiplayer', { exact: true })
  for (const [mod, name, button, target] of [
    ['fastermp', 'Faster RP', 'Entrar', `sixm://join/1.2.3.4%3A30120?fp=${H('b')}`],
    ['vimp', 'VI Drug Wars', 'Entrar', 'vimp://connect/5.6.7.8:7788'],
    ['leonidamp', 'Leonida Official', 'Abrir LeonidaMP', exe]
  ]) {
    await pick.selectOption(mod)
    await expect(rows).toHaveCount(1)
    await expect(page.locator('.ficha__nome')).toHaveText(name)
    await page.locator('.cta', { hasText: button }).click()
    await expect.poll(async () => (await opened()).at(-1)).toBe(target)
    await restore()
  }
  // one list that fails does not take the others away
  await pick.selectOption('all')
  body = () => ({ status: 503, text: '' })
  await page.getByRole('button', { name: 'Atualizar lista' }).click()
  await expect(page.locator('.server__error')).toContainText('de AmericasM.')
  await expect(rows).toHaveCount(13)
  await app.close()
})
