import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

/**
 * Providers de ponta a ponta contra um GitHub simulado local:
 * releases → pasta dos ports → download do zip → extração → setup → jogar → atualizar → remover.
 */

const root = mkdtempSync(join(tmpdir(), 'launcher-providers-'))
const dl = join(root, 'downloads')
mkdirSync(dl)

/** Monta o zip de uma release com uma pasta na raiz (como o GitHub costuma ter). */
function makeZip(name: string, files: Record<string, string>): void {
  const src = join(root, 'src', name)
  mkdirSync(join(src, name), { recursive: true })
  for (const [f, body] of Object.entries(files)) writeFileSync(join(src, name, f), body)
  execFileSync(join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', join(dl, `${name}.zip`), '-C', src, name])
}

// jogar.bat grava quem abriu e qual versão, para o teste conferir
const playBat = '@echo off\r\necho %LAUNCHER_PORT_ID% %LAUNCHER_PORT_VERSION%> "%LAUNCHER_GAME_DIR%\\jogou.txt"\r\n'
makeZip('p1-v1.0.0', { 'jogar.bat': playBat, 'versao.txt': '1.0.0' })
makeZip('p1-v1.1.0', { 'jogar.bat': playBat, 'versao.txt': '1.1.0', 'novo.dll': 'só na 1.1.0' })
makeZip('p2-v2.0.0', {
  'jogar.bat': playBat,
  'setup.ps1': 'Set-Content -Path (Join-Path $env:LAUNCHER_PORT_DIR "setup-ok.txt") -Value $env:LAUNCHER_PORT_VERSION\r\n'
})

let base = ''
const rel = (tag: string, zip: string, date: string, prerelease = false, body = ''): object => ({
  tag_name: tag,
  name: tag,
  prerelease,
  draft: false,
  published_at: date,
  body,
  html_url: `https://github.com/teste/x/releases/tag/${tag}`,
  assets: [{ name: `${zip}.zip`, browser_download_url: `${base}/dl/${zip}.zip`, size: readFileSync(join(dl, `${zip}.zip`)).length }]
})
const releases: Record<string, () => object[]> = {
  'teste/p1': () => [rel('v1.2.0-beta', 'p1-v1.1.0', '2026-05-01T00:00:00Z', true), rel('v1.0.0', 'p1-v1.0.0', '2026-01-01T00:00:00Z')],
  'teste/p2': () => [rel('v2.0.0', 'p2-v2.0.0', '2026-02-01T00:00:00Z')],
  // release que declara um arquivo maior que qualquer disco: a instalação precisa recusar antes de baixar
  'teste/gigante': () => [{ ...rel('v9.0.0', 'p2-v2.0.0', '2026-02-01T00:00:00Z'), assets: [{ name: 'g.zip', browser_download_url: `${base}/dl/p2-v2.0.0.zip`, size: 4e15 }] }]
}
let p1Published = false // vira true no meio do teste: "sai" a v1.1.0
let principalFora = true // repositório principal do p7: fora do ar até o teste "consertar"
/** repositórios consultados no GitHub simulado, em ordem */
const pedidosGithub: string[] = []

// changelog bilíngue como o das releases reais (inglês primeiro, "Novidades" em português depois)
const NOTAS_V110 = [
  '**Português abaixo.**',
  '',
  "## What's new in 1.1.0",
  '- **Faster** first start',
  '',
  '## Novidades da 1.1.0',
  '- **Primeira abertura mais rápida**',
  '- Corrige o travamento `0x887A0005`',
  '  - em placas de 8 GB',
  '- [Relatório](https://github.com/teste/p1/issues/1)'
].join('\n')
const notasMuitos = (n: string): string =>
  [`## O que mudou no port ${n}`, '', `- **Correção** de áudio no port ${n}`, '- Menos memória: `stream_budget` automático', '', '> Atualize pelo launcher.', '', '<details>Full Changelog: https://github.com/muitos/x/compare/v2.9.0...v3.0.0</details>'].join('\n')

let server: Server
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? ''
    // PortWatch falso: pontuação do Lab (corrida) e testes com a RTX 5070
    if (url === '/data/community.json') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ builds: { um: { name: 'Um', repo: 'teste/p1', lab: { score: 91.2 } }, dois: { name: 'Dois', repo: 'teste/p2', lab: { score: 80 } } } }))
    }
    if (url === '/api/lab/samples') {
      const t = (fps: number): number[] => [0, 0, 32, 1, 5, fps, 10, 0]
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ gpus: ['RTX 5070'], cpus: ['Ryzen 7 5800X3D'], builds: [{ id: 'um', modes: { off: [], on: [t(20), t(22)] } }, { id: 'dois', modes: { off: [], on: [t(40), t(44)] } }] }))
    }
    // actiVIty falso: o Port Tres, que o PortWatch não acompanha, com o FPS do teste justo na placa de referência
    if (url === '/api/overview') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(
        JSON.stringify({
          builds: [
            {
              id: 'tres',
              name: 'Tres',
              rank: 2,
              score: { value: 79 },
              status: 'Playable',
              verified: true,
              vendors: ['nvidia', 'amd'],
              repoUrl: 'https://github.com/teste/nao-existe',
              benchmark: { gpu: 'NVIDIA RTX 5050 Laptop 8 GB', avgFps: 20.9, referenceRig: true }
            }
          ]
        })
      )
    }
    if (url === '/api/estimator') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(
        JSON.stringify({
          gpus: [
            { id: 'rtx5050m', name: 'NVIDIA RTX 5050 Laptop', vendor: 'nvidia', perf: 0.5, defaultVram: 8 },
            { id: 'rtx5070', name: 'NVIDIA RTX 5070', vendor: 'nvidia', perf: 1.24, defaultVram: 12 }
          ],
          cpus: [{ id: '5800x3d', name: 'AMD Ryzen 7 5800X3D', group: 'AMD Ryzen', perf: 0.95 }],
          buildBaselines: {},
          consoleProfile: { baseline: 'series-s', seriesXOverS: 0.78, smallVramGb: 10, seriesXOverSSmallVram: 0.29 },
          measuredFairFps: {}
        })
      )
    }
    const m = url.match(/^\/repos\/([^/]+\/[^/]+)\/releases/)
    if (m) pedidosGithub.push(m[1])
    if (m && m[1] === 'teste/instavel') {
      if (principalFora) return res.writeHead(502).end('{"message":"Bad Gateway"}')
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify([rel('v6.0.0', 'p2-v2.0.0', '2026-12-05T00:00:00Z', false, '- Voltou o principal')]))
    }
    if (m && m[1].startsWith('muitos/')) {
      const n = m[1].slice('muitos/'.length)
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify([rel('v3.0.0', 'p2-v2.0.0', '2026-11-01T00:00:00Z', false, notasMuitos(n)), rel('v2.9.0', 'p2-v2.0.0', '2026-10-01T00:00:00Z', false, '')]))
    }
    if (m) {
      const list = releases[m[1]]
      if (!list) return res.writeHead(404).end('{"message":"Not Found"}')
      const out = list()
      if (m[1] === 'teste/p1' && p1Published) out.unshift(rel('v1.1.0', 'p1-v1.1.0', '2026-06-01T00:00:00Z', false, NOTAS_V110))
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(out))
    }
    // servidor Gitea/Forgejo: mesma forma de release, outro caminho de API, soma SHA-256 publicada junto
    const g = url.match(/^\/api\/v1\/repos\/gitea\/(p5|p6)\/releases/)
    if (g) {
      pedidosGithub.push(`gitea/${g[1]}`)
      const zip = readFileSync(join(dl, 'p2-v2.0.0.zip'))
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(
        JSON.stringify([
          {
            tag_name: 'v5.0.0',
            name: 'v5.0.0',
            prerelease: false,
            draft: false,
            published_at: '2026-12-01T00:00:00Z',
            body: '## Novidades\n- Veio do Gitea',
            html_url: `${base}/gitea/${g[1]}/releases/tag/v5.0.0`,
            assets: [
              { name: 'p2-v2.0.0.zip', browser_download_url: `${base}/dl/p2-v2.0.0.zip`, size: zip.length },
              { name: 'SHA256SUMS.txt', browser_download_url: `${base}/sums/${g[1]}.txt`, size: 100 }
            ]
          }
        ])
      )
    }
    const sums = url.match(/^\/sums\/(p5|p6)\.txt$/)
    if (sums) {
      // p5 publica a soma certa; p6, uma soma que não bate (arquivo trocado no caminho)
      const hash = sums[1] === 'p5' ? createHash('sha256').update(readFileSync(join(dl, 'p2-v2.0.0.zip'))).digest('hex') : 'f'.repeat(64)
      res.writeHead(200, { 'content-type': 'text/plain' })
      return res.end(`${hash}  p2-v2.0.0.zip\n${'0'.repeat(64)}  outro.zip\n`)
    }
    const d = url.match(/^\/dl\/(.+\.zip)$/)
    if (d && existsSync(join(dl, d[1]))) {
      const body = readFileSync(join(dl, d[1]))
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': body.length })
      return res.end(body)
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
test.afterAll(() => server.close())

test('providers: escolhe pasta, instala, joga, atualiza, pre-release, remove', async () => {
  test.setTimeout(90_000)
  const game = join(root, 'jogo')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const ports = join(root, 'meus-ports')
  const providersFile = join(root, 'providers.json')
  writeFileSync(
    providersFile,
    JSON.stringify({
      providers: [
        { id: 'p1', name: 'Port Um', description: 'Joga por .bat', repo: 'teste/p1', saves: '{port}/data/saves', beforePlay: { ini: '{port}/launcher.ini', set: { game_dir: '{game}' } }, play: '{port}\\jogar.bat' },
        { id: 'p2', name: 'Port Dois', repo: 'teste/p2', saves: '{port}\\data\\saves', setup: '{port}\\setup.ps1', play: [{ label: 'Series X', run: '{port}\\jogar.bat' }, { label: 'Series S', run: '{port}\\jogar.bat' }] },
        { id: 'p3', name: 'Port Tres', repo: 'teste/nao-existe', play: '{port}\\x.exe' },
        { id: 'p4', name: 'Port Gigante', repo: 'teste/gigante', play: '{port}\\jogar.bat' }
      ]
    })
  )
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    // verificação automática a cada 1,5 s (no app: 5 min)
    env: { ...process.env, LAUNCHER_PROVIDERS_FILE: providersFile, LAUNCHER_GITHUB_API: base, LAUNCHER_PROVIDERS_POLL_MS: '1500' } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  const fase = (): Promise<string | null> => page.locator('.palco').getAttribute('data-fase')
  const row = (name: string) => page.locator('.provider', { hasText: name })

  // jogo já instalado → segunda tela
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
  }, game)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  await expect.poll(fase).toBe('ready')
  await expect(page.locator('.provider')).toHaveCount(4)
  // nada instalado: só o escolhido (o primeiro) é consultado; os outros esperam ser escolhidos
  await expect.poll(() => pedidosGithub.includes('teste/p1')).toBe(true)
  await page.waitForTimeout(600)
  expect(pedidosGithub).not.toContain('teste/nao-existe')
  expect(pedidosGithub).not.toContain('teste/p2')

  // the overview comes first; versions have their own tab
  await expect(page.getByRole('tab', { name: 'Visão geral' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /Versões/ }).click()
  // versões: lista, sem pre-release por padrão; a caixa mostra a beta
  const versoes = page.getByRole('radiogroup', { name: 'Versão de Port Um' }).getByRole('radio')
  await expect(versoes).toHaveCount(1)
  await expect(versoes.first()).toBeChecked()
  await expect(page.locator('.versao__tag')).toHaveText(['v1.0.0'])
  await page.getByLabel('Mostrar pre-releases').check()
  await expect(versoes).toHaveCount(2)
  await expect(page.locator('.versao', { hasText: 'v1.2.0-beta' })).toContainText('pre-release')
  await page.getByLabel('Mostrar pre-releases').uncheck()

  // primeiro Instalar pergunta a pasta dos ports num seletor de PASTA (não "Salvar como"), aberto já na sugestão
  type Pedido = { defaultPath?: string; properties?: string[]; existia?: boolean }
  const responder = (escolha: string): Promise<void> =>
    app.evaluate(({ dialog }, d) => {
      const g = globalThis as unknown as { pedidos: Pedido[] }
      g.pedidos ??= []
      dialog.showOpenDialog = (async (_w: unknown, o: Pedido) => {
        const fs = process.getBuiltinModule('node:fs') as typeof import('node:fs')
        g.pedidos.push({ ...o, existia: !!o.defaultPath && fs.existsSync(o.defaultPath) })
        return { canceled: false, filePaths: [d] }
      }) as unknown as typeof dialog.showOpenDialog
    }, escolha)
  // escolher a pasta do jogo é recusado (os ports se misturariam aos arquivos dele)
  await responder(game)
  await page.locator('.cta').click()
  await expect(page.getByText('Escolha uma pasta fora da pasta do jogo.')).toBeVisible()
  await expect(row('Port Um')).toContainText('Não instalado')
  await responder(ports)
  await page.locator('.cta').click()
  await expect(row('Port Um')).toContainText('v1.0.0 instalada', { timeout: 20_000 })
  const pedidos = await app.evaluate(() => (globalThis as unknown as { pedidos: Pedido[] }).pedidos)
  expect(pedidos[0].properties).toContain('openDirectory')
  expect(pedidos[0].defaultPath).toMatch(/ports$/)
  expect(pedidos[0].existia).toBe(true) // criada antes, para o seletor abrir dentro dela
  expect(readFileSync(join(ports, 'p1', 'versao.txt'), 'utf8')).toBe('1.0.0') // pasta da raiz do zip foi achatada

  // jogar roda o script do provider escolhido
  await expect(page.locator('.cta')).toHaveText(/Jogar/)
  await expect(page.locator('.open-with')).toHaveCount(0) // one way, without a name
  await page.locator('.cta').click()
  await expect.poll(() => (existsSync(join(game, 'jogou.txt')) ? readFileSync(join(game, 'jogou.txt'), 'utf8').trim() : '')).toBe('p1 v1.0.0')
  // antes de jogar, o .ini do port aponta para a pasta do jogo
  expect(readFileSync(join(ports, 'p1', 'launcher.ini'), 'utf8')).toBe(`game_dir = ${game}\r\n`)
  // jogando (janela minimizada), não fica consultando o GitHub
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized())).toBe(true)
  await page.waitForTimeout(1200) // uma consulta que já tinha saído termina (com os testes em paralelo, demora)
  const minimizado = pedidosGithub.length
  await page.waitForTimeout(3500)
  expect(pedidosGithub.slice(minimizado)).toEqual([])
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())

  // sai versão nova: a tela percebe sozinha (sem Verificar) e avisa; não instala sozinho
  writeFileSync(join(ports, 'p1', 'meu-save.txt'), 'progresso')
  p1Published = true
  await expect(row('Port Um')).toContainText('nova: v1.1.0', { timeout: 10_000 })
  await expect(page.locator('.novidade')).toContainText('Saiu v1.1.0 de Port Um')
  await page.screenshot({ path: 'test-results/providers-novidade.png' })
  await page.getByRole('button', { name: 'Dispensar aviso' }).click()
  await expect(page.locator('.novidade')).toHaveCount(0)
  expect(readFileSync(join(ports, 'p1', 'versao.txt'), 'utf8')).toBe('1.0.0')
  // changelog da versão nova: parte em português primeiro, markdown formatado (sem ** à mostra)
  const nova = page.locator('.versao', { hasText: 'v1.1.0' })
  await expect(nova).toHaveAttribute('data-nova', 'true')
  await expect(page.locator('.versions__newer')).toContainText('1 nova desde a v1.0.0')
  await expect(nova.getByRole('radio')).toBeChecked()
  const notes = page.locator('.version-notes')
  await expect(notes.locator('.md strong').first()).toHaveText('Primeira abertura mais rápida')
  await expect(notes.locator('.md code')).toHaveText('0x887A0005')
  await expect(notes.locator('.md a')).toHaveAttribute('href', 'https://github.com/teste/p1/issues/1')
  await expect(notes.locator('.md')).not.toContainText('**')
  // the language button is above the text, so long notes don't hide it
  const language = notes.getByRole('button', { name: 'Original' })
  expect((await language.boundingBox())!.y).toBeLessThan((await notes.locator('.md').boundingBox())!.y)
  await language.click()
  await expect(notes.locator('.md')).toContainText('Faster')
  await notes.getByRole('button', { name: 'Em português' }).click()
  // and it is in the overview too
  await page.getByRole('tab', { name: 'Visão geral' }).click()
  await page.locator('.overview').getByRole('button', { name: 'Original' }).click()
  await expect(page.locator('.overview .md')).toContainText('Faster')
  await page.getByRole('tab', { name: /Versões/ }).click()
  const slot1 = join(ports, 'p1', 'data', 'saves', 'slot1.sav')
  mkdirSync(join(slot1, '..'), { recursive: true })
  writeFileSync(slot1, 'progresso na 1.0.0')
  await page.locator('.page-action').getByRole('button', { name: 'Atualizar para v1.1.0' }).click()
  await expect(row('Port Um')).toContainText('v1.1.0 instalada', { timeout: 20_000 })
  expect(readFileSync(join(ports, 'p1', 'versao.txt'), 'utf8')).toBe('1.1.0')
  expect(readFileSync(join(ports, 'p1', 'meu-save.txt'), 'utf8')).toBe('progresso')
  expect(readFileSync(join(ports, 'p1', 'novo.dll'), 'utf8')).toBe('só na 1.1.0')
  expect(readFileSync(slot1, 'utf8')).toBe('progresso na 1.0.0')

  // voltar versão: pacote completo da antiga; sai o que só a nova trouxe; o que é do jogador e os saves ficam
  writeFileSync(slot1, 'progresso na 1.1.0')
  await page.locator('.versao', { hasText: 'v1.0.0' }).click()
  await page.getByRole('button', { name: 'Voltar para v1.0.0' }).click()
  await expect(row('Port Um')).toContainText('v1.0.0 · nova: v1.1.0', { timeout: 20_000 })
  expect(readFileSync(join(ports, 'p1', 'versao.txt'), 'utf8')).toBe('1.0.0')
  expect(existsSync(join(ports, 'p1', 'novo.dll'))).toBe(false)
  expect(readFileSync(join(ports, 'p1', 'meu-save.txt'), 'utf8')).toBe('progresso')
  expect(readFileSync(slot1, 'utf8')).toBe('progresso na 1.1.0')

  // save slot with a header as the game writes it: mission name (UTF-16 at 0x24) and save time (0x10)
  const headerBytes = Buffer.alloc(296)
  // 2 h ahead: the backups (no header, dated by their files) end up older than the current save
  headerBytes.writeUInt32LE(Math.floor(Date.now() / 1000) + 7200, 0x10)
  headerBytes.write('(Salvamento automático) Don sumiu', 0x24, 'utf16le')
  const headerFile = join(ports, 'p1', 'data', 'saves', '0009000000000001', 'SARC0015~f3ad', 'v246', '1')
  mkdirSync(join(headerFile, '..'), { recursive: true })
  writeFileSync(headerFile, headerBytes)
  // next to it, the save data: "ASAV" and the game completion (float32 at 0x158)
  const dataBytes = Buffer.alloc(0x400)
  dataBytes.write('ASAV', 0, 'latin1')
  dataBytes.writeFloatLE(19.8, 0x158)
  writeFileSync(join(headerFile, '..', '0'), dataBytes)

  // aba Saves: cada troca de versão guardou uma cópia, com a versão de onde os saves vieram
  await page.getByRole('tab', { name: 'Saves' }).click()
  await expect(page.locator('.saves__titulo')).toHaveText('Saves de Port Um v1.0.0')
  await expect(page.locator('.saves__point')).toContainText('Don sumiu · 19,80% do jogo · salvamento automático · salvo em ')
  // most recent save first; both backups are older than the current save
  await expect(page.locator('.origem').first()).toContainText('antes de voltar para v1.0.0')
  await expect(page.locator('.origem').nth(1)).toContainText('antes de atualizar para v1.1.0')
  await expect(page.locator('.origem[data-older] .selo', { hasText: 'mais antigo' })).toHaveCount(2)
  await expect(page.locator('.saves__meta')).toContainText('3 arquivos')
  const antesDeVoltar = page.locator('.origem', { hasText: 'antes de voltar para v1.0.0' })
  await expect(antesDeVoltar.locator('.origem__tag')).toHaveText('v1.1.0')
  await expect(page.locator('.origem', { hasText: 'antes de atualizar para v1.1.0' }).locator('.origem__tag')).toHaveText('v1.0.0')
  // trazer uma cópia pede confirmação e guarda os saves de agora antes de trocar
  writeFileSync(slot1, 'save estragado')
  await antesDeVoltar.getByRole('button', { name: 'Trazer' }).click()
  await expect(page.locator('.saves__warning')).toContainText('mais antigo que o daqui')
  await antesDeVoltar.getByRole('button', { name: 'Substituir mesmo assim' }).click()
  await expect(page.locator('.saves__warning')).toBeEmpty()
  await expect(page.locator('.saves__aviso')).toContainText('Os que estavam aqui viraram uma cópia')
  expect(readFileSync(slot1, 'utf8')).toBe('progresso na 1.1.0')
  await expect(page.locator('.origem', { hasText: 'antes de trazer saves de cópia de Port Um v1.1.0' })).toBeVisible()
  // guardar cópia à mão
  await page.getByRole('button', { name: 'Guardar cópia' }).click()
  await expect(page.locator('.origem', { hasText: 'guardada por você' })).toBeVisible()
  await page.getByRole('tab', { name: /Versões/ }).click()

  // provider com setup em PowerShell
  await row('Port Dois').click()
  await expect(page.locator('.cta')).toBeEnabled() // versões chegam ao escolher
  await page.locator('.cta').click()
  await expect(row('Port Dois')).toContainText('v2.0.0 instalada', { timeout: 30_000 })
  expect(readFileSync(join(ports, 'p2', 'setup-ok.txt'), 'utf8').trim()).toBe('v2.0.0')
  // two ways to open it: one Play button, and the choice next to the tabs
  await expect(page.locator('.cta')).toHaveText(/Jogar/)
  await page.locator('.open-with__option', { hasText: 'Series S' }).click()
  await expect(page.getByRole('radio', { name: 'Series S' })).toBeChecked()
  await page.locator('.cta').click()
  await expect.poll(() => readFileSync(join(game, 'jogou.txt'), 'utf8').trim()).toBe('p2 v2.0.0')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].restore())

  // opening a port whose saves are behind another port's: the ficha asks to bring the newest one
  const oferta = page.locator('.save-novo')
  await expect(oferta).toContainText('Port Um v1.0.0 tem um save mais novo. Trazer para Port Dois?')
  // Port Um's saves came back from a backup without a slot header: dated by the files
  await expect(oferta.locator('.save-novo__meta')).toHaveText('alterados agora · nenhum aqui ainda')
  for (const [w, h] of [[1024, 600], [1280, 720]] as const) {
    await app.evaluate(({ BrowserWindow }, [cw, ch]) => BrowserWindow.getAllWindows()[0].setContentSize(cw, ch), [w, h])
    await page.waitForTimeout(300)
    await page.screenshot({ path: `test-results/providers-save-novo-${w}.png` })
    const fit = await page.evaluate(() => {
      const r = (s: string): DOMRect => document.querySelector(s)!.getBoundingClientRect()
      const o = document.querySelector<HTMLElement>('.save-novo')!
      const meta = r('.save-novo__meta')
      const acoes = r('.save-novo__acoes')
      return { overflow: o.scrollWidth > o.clientWidth + 1 || meta.right > acoes.left, panel: r('.comando').bottom <= r('.cena').bottom + 1 }
    })
    expect(fit.overflow).toBe(false)
    expect(fit.panel).toBe(true)
  }

  // levar os saves de um port para outro
  await page.getByRole('tab', { name: 'Saves' }).click()
  await expect(page.locator('.saves__titulo')).toHaveText('Nenhum save ainda')
  // a pasta de saves nasce com a instalação (dá para abrir antes de jogar); sem save, nada para guardar
  expect(existsSync(join(ports, 'p2', 'data', 'saves'))).toBe(true)
  await expect(page.getByRole('button', { name: 'Guardar cópia' })).toHaveCount(0)
  // the game saved while the tab was open: Atualizar reads the folder again
  const gameSave = join(ports, 'p2', 'data', 'saves', 'slot9.sav')
  writeFileSync(gameSave, 'saved by the game')
  await page.locator('.saves__refresh').click()
  await expect(page.locator('.saves__titulo')).toHaveText('Saves de Port Dois v2.0.0')
  rmSync(gameSave)
  await page.locator('.saves__refresh').click()
  await expect(page.locator('.saves__titulo')).toHaveText('Nenhum save ainda')
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { abertas: string[] }
    g.abertas = []
    shell.openPath = (async (p: string) => (g.abertas.push(p), '')) as typeof shell.openPath
  })
  await page.getByRole('button', { name: 'Abrir pasta' }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { abertas: string[] }).abertas)).toEqual([join(ports, 'p2', 'data', 'saves')])
  await expect(page.locator('.origem', { hasText: 'atuais' })).toContainText('Port Um')
  // one click in the offer brings them (nothing here to back up), and the offer goes away
  await oferta.getByRole('button', { name: 'Trazer save' }).click()
  await expect(page.locator('.save-novo__feito')).toHaveText('Saves de Port Um v1.0.0 trazidos para Port Dois.')
  await expect(oferta).toHaveCount(0)
  await expect(page.locator('.saves__titulo')).toHaveText('Saves de Port Dois v2.0.0')
  expect(readFileSync(join(ports, 'p2', 'data', 'saves', 'slot1.sav'), 'utf8')).toBe('progresso na 1.1.0')
  // port instalado fora do launcher: escolhe a pasta dele e o launcher acha data\saves lá dentro
  const escolher = (d: string): Promise<void> =>
    app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [dir] })) as unknown as typeof dialog.showOpenDialog
    }, d)
  await escolher(dl) // pasta sem saves: explica e não mexe
  await page.getByRole('button', { name: 'De outra pasta' }).click()
  await expect(page.locator('.ficha__erro')).toContainText('Não achei saves')
  expect(readFileSync(join(ports, 'p2', 'data', 'saves', 'slot1.sav'), 'utf8')).toBe('progresso na 1.1.0')
  const solto = join(root, 'Port-Solto-1.6.2')
  mkdirSync(join(solto, 'data', 'saves'), { recursive: true })
  writeFileSync(join(solto, 'data', 'saves', 'slot1.sav'), 'progresso do port solto')
  await escolher(solto)
  await page.getByRole('button', { name: 'De outra pasta' }).click()
  await expect(page.locator('.saves__aviso')).toHaveText(`Saves de ${join(solto, 'data', 'saves')} trazidos para Port Dois. Os que estavam aqui viraram uma cópia.`)
  await expect(page.locator('.ficha__erro')).toHaveCount(0)
  expect(readFileSync(join(ports, 'p2', 'data', 'saves', 'slot1.sav'), 'utf8')).toBe('progresso do port solto')
  await expect(page.locator('.origem', { hasText: `antes de trazer saves de ${join(solto, 'data', 'saves')}` })).toBeVisible()
  await page.screenshot({ path: 'test-results/providers-saves.png' })
  // Port Um saves again later: its save is now newer than the ones from that folder, so it asks again;
  // "Agora não" hides it for this pair of saves
  const later = new Date(Date.now() + 3_600_000)
  utimesSync(join(ports, 'p1', 'data', 'saves', 'slot1.sav'), later, later)
  await page.locator('.saves__refresh').click()
  await expect(oferta).toContainText('Port Um v1.0.0 tem um save mais novo')
  await expect(oferta.locator('.save-novo__meta')).toContainText('aqui: salvo em ')
  await oferta.getByRole('button', { name: 'Agora não' }).click()
  await expect(oferta).toHaveCount(0)
  expect(readFileSync(join(ports, 'p2', 'data', 'saves', 'slot1.sav'), 'utf8')).toBe('progresso do port solto')
  await page.getByRole('tab', { name: /Versões/ }).click()

  // repositório inexistente: explica e não deixa instalar
  await row('Port Tres').click()
  await expect(page.locator('.ficha__erro')).toContainText('não encontrado')
  await expect(row('Port Tres')).toContainText('Sem acesso às versões')
  await expect(page.locator('.cta')).toBeDisabled()

  // sem espaço no disco dos ports: recusa antes de baixar e explica
  await row('Port Gigante').click()
  await expect(page.locator('.cta')).toBeEnabled()
  await page.locator('.cta').click()
  await expect(page.locator('.ficha__erro')).toContainText('Pouco espaço')
  await expect(row('Port Gigante')).toContainText('Falhou')
  expect(existsSync(join(ports, 'p4'))).toBe(false)

  // remover pede dois cliques e apaga só a pasta do provider
  await row('Port Um').click()
  await page.getByRole('tab', { name: 'Visão geral' }).click()
  await page.getByRole('button', { name: 'Remover' }).click()
  await page.getByRole('button', { name: /Clique de novo/ }).click()
  await expect(row('Port Um')).toContainText('Não instalado')
  expect(existsSync(join(ports, 'p1'))).toBe(false)
  expect(existsSync(join(ports, 'p2', 'jogar.bat'))).toBe(true)
  // os saves do port removido ficaram numa cópia, fora da pasta dos ports
  const copias = join(userData, 'saves', 'p1')
  expect(readdirSync(copias).some((d) => readFileSync(join(copias, d, 'copia.json'), 'utf8').includes('antes de remover'))).toBe(true)

  // tela de providers cabe em 1024x600 sem estouro e com alvos grandes
  await row('Port Dois').click()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 600))
  await page.waitForTimeout(400)
  const problems = await page.evaluate(() => {
    const out: string[] = []
    const doc = document.documentElement
    if (doc.scrollWidth > doc.clientWidth) out.push('rolagem horizontal')
    if (doc.scrollHeight > doc.clientHeight) out.push('rolagem vertical')
    for (const el of document.querySelectorAll<HTMLElement>('.cta, .titulo-jogo')) {
      if (el.scrollWidth > el.clientWidth + 1) out.push(`estouro em .${el.className.split(' ')[0]}`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('.cena button, .cena label, .cena select')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height < 40) out.push(`alvo pequeno: ${el.textContent?.trim() || el.getAttribute('aria-label')} (${Math.round(r.height)}px)`)
    }
    const cena = document.querySelector('.cena')!.getBoundingClientRect()
    const painel = document.querySelector('.comando')!.getBoundingClientRect()
    if (painel.bottom > cena.bottom + 1) out.push('painel passa da janela')
    // índice e ficha: começam e terminam na mesma linha
    const r = (s: string): DOMRect => document.querySelector(s)!.getBoundingClientRect()
    if (Math.abs(r('.indice__topo').top - r('.ficha__topo').top) > 1) out.push('topos desalinhados')
    for (const el of document.querySelectorAll<HTMLElement>('.filtros, .filtro, .page-action button, .open-with__option, .ficha')) {
      if (el.scrollWidth > el.clientWidth + 1) out.push(`estouro em ${el.className} "${el.textContent?.trim()}"`)
    }
    const ctas = [...document.querySelectorAll<HTMLElement>('.cta')]
    if (ctas.length !== 1) out.push(`esperava 1 botão de jogar, há ${ctas.length}`)
    const ways = document.querySelectorAll('.open-with__option').length
    if (ways !== 2) out.push(`esperava 2 formas de jogar, há ${ways}`)
    return out
  })
  await page.screenshot({ path: 'test-results/providers-1024x600.png' })
  expect(problems).toEqual([])
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720))
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/providers.png' })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1920, 1080))
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/providers-1920.png' })

  // "Fechar o Ignite ao jogar": desmarcado por padrão (Jogar só minimiza, visto acima); marcado, Jogar abre o port e fecha
  await page.getByRole('button', { name: 'Configurações' }).click()
  const fecharAoJogar = page.getByLabel('Fechar o Ignite ao jogar')
  await expect(fecharAoJogar).not.toBeChecked()
  await fecharAoJogar.check()
  await expect(fecharAoJogar).toBeChecked()
  expect(JSON.parse(readFileSync(join(userData, 'preferencias.json'), 'utf8'))).toEqual({ closeOnPlay: true, forceAddons: false })
  await page.keyboard.press('Escape')
  rmSync(join(game, 'jogou.txt'), { force: true })
  const fechou = new Promise<void>((r) => app.once('close', () => r()))
  await page.locator('.cta').first().click()
  await fechou
  await expect.poll(() => existsSync(join(game, 'jogou.txt'))).toBe(true)
})

test('catálogo com 55 ports: busca, filtros, consulta sob demanda e changelog', async () => {
  test.setTimeout(60_000)
  const game = join(root, 'jogo-55')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const providersFile = join(root, 'providers-55.json')
  const many = Array.from({ length: 55 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0')
    return { id: `m${n}`, name: `Port ${n}`, description: i === 36 ? 'Port com ação no áudio' : i === 0 ? `${'Long description of what this port needs. '.repeat(9)}The end.` : `Port número ${n}`, repo: `muitos/p${n}`, play: '{port}\jogar.bat' }
  })
  writeFileSync(providersFile, JSON.stringify({ providers: many }))
  const antes = pedidosGithub.length
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: { ...process.env, LAUNCHER_PROVIDERS_FILE: providersFile, LAUNCHER_GITHUB_API: base, LAUNCHER_PORTS_DIR: join(root, 'ports-55') } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 600))
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
  }, game)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  await expect(page.locator('.provider')).toHaveCount(55)
  await expect(page.locator('.filtro').first()).toContainText('55')

  // a description that does not fit: "Ver mais" shows the whole text and the page still fits the window
  const about = page.locator('.ficha__descricao')
  const hidden = (): Promise<boolean> => about.evaluate((el) => getComputedStyle(el).overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 1)
  expect(await hidden()).toBe(true)
  await page.screenshot({ path: 'test-results/description-closed.png' })
  await page.getByRole('button', { name: 'Ver mais' }).click()
  expect(await hidden()).toBe(false)
  const fit = await page.evaluate(() => {
    const h = (s: string): DOMRect => document.querySelector(s)!.getBoundingClientRect()
    return { page: document.documentElement.scrollHeight <= document.documentElement.clientHeight, panel: h('.ficha').bottom <= h('.cena').bottom + 1, target: h('.port-about__toggle').height >= 40 }
  })
  await page.screenshot({ path: 'test-results/description-open.png' })
  expect(fit).toEqual({ page: true, panel: true, target: true })
  await page.getByRole('button', { name: 'Ver menos' }).click()
  expect(await hidden()).toBe(true)

  // nada instalado: abrir o catálogo consulta só o escolhido, não os 55 (limite de 60/h do GitHub)
  await page.getByRole('tab', { name: /Versões/ }).click()
  await expect(page.locator('.versao')).toHaveCount(2)
  await page.waitForTimeout(800)
  expect(pedidosGithub.slice(antes)).toEqual(['muitos/p01'])

  // a página não rola: quem rola é a lista
  const rolagem = await page.evaluate(() => {
    const l = document.querySelector('.indice__lista')!
    return { pagina: document.documentElement.scrollHeight > document.documentElement.clientHeight, lista: l.scrollHeight > l.clientHeight }
  })
  expect(rolagem).toEqual({ pagina: false, lista: true })

  // "/" vai para a busca; busca sem acento acha pela descrição; Esc limpa
  await page.keyboard.press('/')
  await expect(page.getByLabel('Buscar port')).toBeFocused()
  await page.keyboard.type('acao no audio')
  await expect(page.locator('.provider')).toHaveCount(1)
  await expect(page.locator('.provider')).toContainText('Port 37')
  await page.locator('.provider', { hasText: 'Port 37' }).click()
  await page.getByLabel('Buscar port').fill('zzz')
  await expect(page.locator('.indice__vazio')).toHaveText('Nenhum port com "zzz".')
  await page.getByLabel('Buscar port').press('Escape')
  await expect(page.locator('.provider')).toHaveCount(55)
  // o escolhido continua à vista na lista longa
  await expect(page.locator('.provider[data-selecionado]')).toBeInViewport()

  // escolhido → consulta na hora e mostra o changelog formatado (título, lista, código, citação, link)
  await expect(page.locator('.ficha__nome')).toHaveText('Port 37')
  const nota = page.locator('.version-notes .md')
  await expect(nota.locator('h3')).toHaveText('O que mudou no port p37')
  await expect(nota.locator('li strong')).toHaveText('Correção')
  await expect(nota.locator('code')).toHaveText('stream_budget')
  await expect(nota.locator('blockquote')).toHaveText('Atualize pelo launcher.')
  await expect(nota.locator('a')).toHaveAttribute('href', 'https://github.com/muitos/x/compare/v2.9.0...v3.0.0')
  await expect(nota).not.toContainText('<details>')
  expect(pedidosGithub).toContain('muitos/p37')

  // filtros
  await page.locator('.filtro', { hasText: 'Instalados' }).click()
  await expect(page.locator('.indice__vazio')).toHaveText('Nenhum port instalado ainda.')
  await page.locator('.filtro', { hasText: 'Todos' }).click()
  await expect(page.locator('.provider')).toHaveCount(55)

  await page.screenshot({ path: 'test-results/catalogo-55-1024x600.png' })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720))
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/catalogo-55.png' })
  await app.close()
})

test('port de um servidor Gitea/Forgejo: versões, changelog e soma SHA-256 conferida', async () => {
  test.setTimeout(60_000)
  const game = join(root, 'jogo-gitea')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const providersFile = join(root, 'providers-gitea.json')
  writeFileSync(
    providersFile,
    JSON.stringify({
      providers: [
        { id: 'p5', name: 'Port Gitea', repo: `${base}/gitea/p5/releases`, play: [{ label: 'Launcher do Gitea', run: '{port}\\jogar.bat' }] },
        { id: 'p6', name: 'Port Adulterado', repo: `${base}/gitea/p6`, play: '{port}\\jogar.bat' },
        // principal no "GitHub" (fora do ar), reserva no Gitea
        {
          id: 'p7',
          name: 'Port Com Reserva',
          repo: ['teste/instavel', `${base}/gitea/p5`],
          // três jogos lado a lado (como o Clancy): precisam caber na ficha
          play: [
            { label: 'Clancy Launcher', run: '{port}\\jogar.bat' },
            { label: 'Series X', run: '{port}\\jogar.bat' },
            { label: 'Series S', run: '{port}\\jogar.bat' }
          ]
        }
      ]
    })
  )
  const ports = join(root, 'ports-gitea')
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: { ...process.env, LAUNCHER_PROVIDERS_FILE: providersFile, LAUNCHER_GITHUB_API: base, LAUNCHER_PORTS_DIR: ports } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
  }, game)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  const row = (name: string) => page.locator('.provider', { hasText: name })

  // versões e changelog vêm da API do Gitea; o botão da ficha leva à página do servidor, não ao GitHub
  await expect(page.locator('.page-links')).toContainText('Página')
  await page.getByRole('tab', { name: /Versões/ }).click()
  await expect(page.locator('.versao__tag')).toHaveText(['v5.0.0'])
  await expect(page.locator('.version-notes .md')).toContainText('Veio do Gitea')
  await expect(page.locator('.ficha__status')).toContainText(`127.0.0.1:${new URL(base).port}/gitea/p5`)

  // instala e confere a soma publicada
  await page.locator('.cta').click()
  await expect(row('Port Gitea')).toContainText('v5.0.0 instalada', { timeout: 20_000 })
  expect(existsSync(join(ports, 'p5', 'jogar.bat'))).toBe(true)
  // only one way to open it, but it has a name: it shows
  await expect(page.locator('.open-with__option')).toHaveText(['Launcher do Gitea'])

  // soma que não bate: recusa antes de extrair e explica
  await row('Port Adulterado').click()
  await expect(page.locator('.cta')).toBeEnabled()
  await page.locator('.cta').click()
  await expect(page.locator('.ficha__erro')).toContainText('não confere com a soma SHA-256')
  expect(existsSync(join(ports, 'p6'))).toBe(false)
  await page.screenshot({ path: 'test-results/providers-gitea.png' })

  // principal fora do ar: usa a reserva e avisa; instala de lá
  await row('Port Com Reserva').click()
  await expect(page.locator('.ficha__reserva')).toContainText(`Usando a reserva em 127.0.0.1:${new URL(base).port}: GitHub não respondeu`)
  await expect(page.locator('.versao__tag')).toHaveText(['v5.0.0'])
  await page.locator('.cta').click()
  await expect(row('Port Com Reserva')).toContainText('v5.0.0 instalada', { timeout: 20_000 })
  await page.screenshot({ path: 'test-results/providers-reserva.png' })

  // as três formas de jogar cabem na ficha, na janela mínima e na grande
  for (const [w, h] of [
    [1024, 600],
    [1600, 900]
  ] as const) {
    await app.evaluate(({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height), [w, h])
    await page.waitForTimeout(300)
    await expect(page.locator('.open-with__option')).toHaveCount(3)
    const fora = await page.evaluate(() => {
      const ficha = document.querySelector('.ficha')!.getBoundingClientRect()
      return [...document.querySelectorAll('.open-with__option')].filter((b) => {
        const r = b.getBoundingClientRect()
        return r.right > ficha.right + 1 || r.left < ficha.left - 1 || b.scrollWidth > b.clientWidth + 1
      }).length
    })
    expect(fora, `${w}x${h}`).toBe(0)
    await page.screenshot({ path: `test-results/providers-3-botoes-${w}.png` })
  }

  // o principal volta: a próxima verificação já usa ele, e a versão dele aparece como atualização
  principalFora = false
  await page.getByRole('button', { name: /Verificar/ }).click()
  await expect(page.locator('.ficha__reserva')).toHaveCount(0)
  await expect(page.locator('.versao__tag').first()).toHaveText('v6.0.0')
  await page.getByRole('tab', { name: 'Visão geral' }).click()
  await expect(page.locator('.page-links')).toContainText('GitHub')
  await app.close()
})

test('PortWatch: % na corrida, FPS com a placa do PC e port recomendado; actiVIty no port que ele não acompanha', async () => {
  const game = join(root, 'jogo-portwatch')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const providersFile = join(root, 'providers-portwatch.json')
  writeFileSync(
    providersFile,
    JSON.stringify({
      providers: [
        { id: 'p1', name: 'Port Um', repo: 'teste/p1', play: '{port}\\x.bat' },
        { id: 'p2', name: 'Port Dois', repo: 'teste/p2', play: '{port}\\x.bat' },
        { id: 'p3', name: 'Port Tres', repo: 'teste/nao-existe', play: '{port}\\x.bat' }
      ]
    })
  )
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    env: {
      ...process.env,
      LAUNCHER_SYSTEM_LOCALE: 'pt-BR',
      LAUNCHER_PROVIDERS_FILE: providersFile,
      LAUNCHER_GITHUB_API: base,
      LAUNCHER_PORTWATCH: base,
      LAUNCHER_PC_GPU: 'NVIDIA GeForce RTX 5070',
      LAUNCHER_PC_CPU: 'AMD Ryzen 7 5800X3D 8-Core Processor',
      LAUNCHER_PC_RAM: '32'
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
  }, game)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  const row = (name: string) => page.locator('.provider', { hasText: name })
  // Port Dois tem o maior FPS com a RTX 5070 (42 contra 21), mesmo atrás na corrida
  await expect(row('Port Dois').locator('.provider__selo')).toHaveText('Recomendado')
  await expect(page.locator('.provider__selo')).toHaveCount(1)
  // ordem: o recomendado, depois a posição no actiVIty (Tres, #2), depois a corrida do PortWatch (Um)
  await expect(page.locator('.provider__nome')).toHaveText(['Port Dois', 'Port Tres', 'Port Um'])
  await row('Port Dois').click()
  const pw = page.locator('.portwatch')
  await expect(pw).toContainText('80,0%')
  await expect(pw).toContainText('No seu PC (RTX 5070)')
  await expect(pw).toContainText('42 fps')
  await expect(pw).toContainText('média de 2 testes com a sua placa')
  await expect(pw).toContainText('ray tracing ligado')
  await expect(pw).toContainText('Recomendado para o seu PC')
  await row('Port Um').click()
  await expect(pw).toContainText('91,2%')
  await expect(pw).toContainText('21 fps')
  await expect(pw).not.toContainText('Recomendado')
  // port que o PortWatch não acompanha: o actiVIty, com a estimativa para a RTX 5070 e o perfil para jogar
  await row('Port Tres').click()
  await expect(page.locator('.portwatch')).toHaveCount(1)
  const act = page.locator('.atividade')
  await expect(act).toContainText('#2')
  await expect(act).toContainText('nota 79 · jogável')
  await expect(act).toContainText('No seu PC (RTX 5070)')
  await expect(act).toContainText('~38 fps')
  await expect(act).toContainText('no Series S, estimativa do actiVIty')
  await expect(act).toContainText('Series X: ~30 fps')
  await expect(act).toContainText('Jogue no Series S')
  await expect(act).toContainText('no Series X o seu PC ficaria abaixo de 30 FPS')
  // o PortWatch tem testes com a placa em outro port: o recomendado continua sendo o dele
  await expect(act).not.toContainText('Recomendado')
  await expect(page.locator('.provider__selo')).toHaveCount(1)
  if (process.env.E2E_SHOT) await page.screenshot({ path: process.env.E2E_SHOT })
  await app.close()
})

test('port picked during the download installs by itself once the game is ready', async () => {
  const game = join(root, 'game-queue')
  mkdirSync(game)
  writeFileSync(join(game, 'game_scarlett_master.exe'), '')
  const providersFile = join(root, 'providers-queue.json')
  writeFileSync(
    providersFile,
    JSON.stringify({
      providers: [
        { id: 'p1', name: 'Port Um', repo: 'teste/p1', play: '{port}\\jogar.bat' },
        { id: 'p2', name: 'Port Dois', repo: 'teste/p2', play: '{port}\\jogar.bat' }
      ]
    })
  )
  const ports = join(root, 'ports-queue')
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'launcher-e2e-'))}`],
    env: {
      ...process.env,
      LAUNCHER_TEST_MAGNET: '1',
      LAUNCHER_INSTALL_FILE: join(root, 'no-install.json'),
      LAUNCHER_INSTALL_DIR: join(root, 'download-queue'),
      LAUNCHER_PROVIDERS_FILE: providersFile,
      LAUNCHER_GITHUB_API: base,
      LAUNCHER_PORTS_DIR: ports
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  await page.getByRole('button', { name: 'Baixar o jogo' }).click()
  const pick = page.locator('.pick', { hasText: 'Port Dois' })
  await pick.click()
  await expect(pick).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.passos')).toContainText('Instalar o Port Dois')
  expect(existsSync(join(ports, 'p2'))).toBe(false)

  await page.getByRole('button', { name: 'Cancelar download' }).click()
  await page.getByRole('button', { name: /Clique de novo/ }).click()
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
  }, game)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  await expect(page.locator('.ficha__nome')).toHaveText('Port Dois')
  await expect(page.locator('.provider', { hasText: 'Port Dois' })).toContainText('v2.0.0 instalada', { timeout: 20_000 })
  expect(existsSync(join(ports, 'p2', 'jogar.bat'))).toBe(true)
  expect(existsSync(join(ports, 'p1'))).toBe(false)
  await app.close()
})
