import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * Abre o app compilado (out/) com um userData temporário, para não mexer no estado real.
 * LAUNCHER_TEST_MAGNET liga o magnet de teste (Sintel) só em dev.
 */
async function launch(env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const userData = mkdtempSync(join(tmpdir(), 'launcher-e2e-'))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${userData}`],
    // sem providers e sem rede por padrão: estes testes cobrem a tela do jogo (providers.spec cobre o resto).
    // install.json: um da pasta temporária (não existe, a menos que o teste o escreva), nunca o do repositório
    env: {
      ...process.env,
      LAUNCHER_PROVIDERS_FILE: join(userData, 'sem-providers.json'),
      LAUNCHER_INSTALL_FILE: join(userData, 'install.json'),
      LAUNCHER_GITHUB_API: 'http://127.0.0.1:9',
      ...env
    } as Record<string, string>
  })
  const page = await app.firstWindow()
  await page.waitForSelector('.comando')
  return { app, page }
}

test('sem magnet configurado mostra o estado "não configurado" e o motivo; corrigir o install.json destrava', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-plano-'))
  const file = join(dir, 'install.json')
  const { app, page } = await launch({ LAUNCHER_INSTALL_FILE: file })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await expect(page.locator('.cta')).toHaveText(/Indisponível/)
  await expect(page.locator('.cta')).toBeDisabled()
  await expect(page.locator('.barra-titulo__nome')).toHaveText('Ignite')
  await expect(page.locator('.titulo-jogo')).toHaveText('Baixe o jogo para começar')
  const motivo = page.locator('.aviso')
  // o arquivo não existe: diz onde procurou
  await expect(motivo).toHaveText(`Não há install.json em ${file}.`)
  await page.screenshot({ path: 'test-results/unconfigured.png' })

  // JSON quebrado (vírgula sobrando): diz que não aceitou e por quê, sem reabrir
  writeFileSync(file, '{ "steps": [ { "id": "jogo", "type": "magnet", "magnet": "magnet:?xt=urn:btih:0000000000000000000000000000000000000000", }, ] }')
  await expect(motivo).toContainText(`${file} não foi aceito: arquivo: JSON inválido`, { timeout: 10_000 })
  await page.screenshot({ path: 'test-results/unconfigured-json.png' })

  // sem magnet no 1º passo
  writeFileSync(file, JSON.stringify({ steps: [{ id: 'extra', type: 'download', urls: ['https://example.com/extra.zip'] }] }))
  await expect(motivo).toContainText('não tem o link do jogo', { timeout: 10_000 })

  // tipo de passo desconhecido: aponta o passo
  writeFileSync(file, JSON.stringify({ steps: [{ id: 'jogo', type: 'magnet', magnet: 'magnet:?xt=urn:btih:0000000000000000000000000000000000000000' }, { id: 'x', type: 'copiar' }] }))
  await expect(motivo).toContainText('steps[1].type', { timeout: 10_000 })

  // magnet de teste válido: sai de "não configurado" sozinho e o aviso some
  writeFileSync(file, JSON.stringify({ steps: [{ id: 'jogo', type: 'magnet', magnet: 'magnet:?xt=urn:btih:0000000000000000000000000000000000000000&dn=teste' }] }))
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase'), { timeout: 10_000 }).toBe('idle')
  await expect(page.locator('.cta')).toBeEnabled()
  await expect(motivo).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

for (const [w, h] of [
  [1024, 600],
  [1920, 1080]
] as const) {
  test(`layout cabe em ${w}x${h} sem estouro nem alvo pequeno`, async () => {
    const { app, page } = await launch({ LAUNCHER_TEST_MAGNET: '1' })
    await app.evaluate(({ BrowserWindow }, [width, height]) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setContentSize(width, height)
    }, [w, h])
    await page.waitForTimeout(400)
    const problems = await page.evaluate(() => {
      const out: string[] = []
      const doc = document.documentElement
      if (doc.scrollWidth > doc.clientWidth) out.push(`rolagem horizontal ${doc.scrollWidth}>${doc.clientWidth}`)
      for (const el of document.querySelectorAll<HTMLElement>('.cta, .titulo-jogo')) {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`estouro em .${el.className.split(' ')[0]}`)
      }
      for (const el of document.querySelectorAll<HTMLElement>('button:not([inert] *)')) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && el.closest('.gaveta') === null && (r.height < 40 || r.width < 40)) out.push(`alvo pequeno: ${el.textContent || el.getAttribute('aria-label')}`)
      }
      for (const el of document.querySelectorAll<HTMLElement>('p, span, button')) {
        const fs = parseFloat(getComputedStyle(el).fontSize)
        if (el.textContent?.trim() && fs < 12) out.push(`texto ${fs}px`)
      }
      // o CTA troca de texto em cada fase: todos precisam caber na coluna, não só o "Baixar o jogo" desta tela
      const cta = document.querySelector<HTMLElement>('.cta')!
      const labels = ['Indisponível', 'Baixar o jogo', 'Pausar', 'Continuar', 'Jogar', 'Tentar de novo']
      for (const label of labels) {
        const probe = cta.cloneNode(true) as HTMLElement
        probe.style.position = 'absolute'
        probe.style.visibility = 'hidden'
        probe.style.width = `${cta.getBoundingClientRect().width}px`
        const text = [...probe.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
        if (text) text.textContent = ` ${label}`
        cta.parentElement!.append(probe)
        if (probe.scrollWidth > probe.clientWidth + 1) out.push(`CTA "${label}" estoura (${probe.scrollWidth}>${probe.clientWidth})`)
        probe.remove()
      }
      return out
    })
    await page.screenshot({ path: `test-results/idle-${w}x${h}.png` })
    expect(problems).toEqual([])
    await app.close()
  })
}

test('Baixar o jogo sugere GameVI, aceita outro nome; cancelar não baixa', async () => {
  const { app, page } = await launch({ LAUNCHER_TEST_MAGNET: '1' })
  const parent = mkdtempSync(join(tmpdir(), 'launcher-pick-'))

  // 1. a janela abre sugerindo ...\GameVI; jogador cancela: nada acontece
  await app.evaluate(({ dialog }) => {
    const g = globalThis as unknown as { suggested?: string }
    dialog.showSaveDialog = (async (_w: unknown, opts: { defaultPath?: string }) => {
      g.suggested = opts.defaultPath
      return { canceled: true, filePath: '' }
    }) as unknown as typeof dialog.showSaveDialog
  })
  await page.getByRole('button', { name: 'Baixar o jogo' }).click()
  await page.waitForTimeout(500)
  expect(await page.locator('.palco').getAttribute('data-fase')).toBe('idle')
  const suggested = await app.evaluate(() => (globalThis as unknown as { suggested?: string }).suggested)
  expect(suggested?.endsWith('\\GameVI')).toBe(true)

  // 2. jogador troca o nome para "Meu Jogo": é essa a pasta usada e o download começa
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as unknown as typeof dialog.showSaveDialog
  }, join(parent, 'Meu Jogo'))
  await page.getByRole('button', { name: 'Baixar o jogo' }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toMatch(/resolving|downloading/)
  await expect(page.locator('.gaveta .caminho')).toHaveText(join(parent, 'Meu Jogo'))

  // speed limit on the download screen: starts without one and is the same value as in the settings
  const limit = page.locator('#limite-download')
  await expect(limit).toHaveValue('0')
  await limit.selectOption('10240')
  await expect(page.locator('#limite')).toHaveValue('10240')
  await limit.selectOption('0')
  await expect(page.locator('#limite')).toHaveValue('0')

  // limpa: cancela (dois cliques) e volta ao início
  await page.getByRole('button', { name: /Cancelar download/ }).click()
  await page.getByRole('button', { name: /Clique de novo/ }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('idle')
  await app.close()
})

test('números não tremem (célula fixa cabe o dígito mais largo)', async () => {
  const { app, page } = await launch()
  const r = await page.evaluate(async () => {
    const probe = document.createElement('span')
    probe.className = 'numero-grande num'
    probe.style.position = 'absolute'
    probe.style.visibility = 'hidden'
    document.body.append(probe)
    const natural: number[] = []
    const cells: number[] = []
    for (const d of '0123456789') {
      probe.innerHTML = d
      natural.push(probe.getBoundingClientRect().width)
      probe.innerHTML = `<span class="dig">${d}</span>`
      cells.push((probe.firstElementChild as HTMLElement).getBoundingClientRect().width)
    }
    probe.remove()
    return { natural, cells }
  })
  expect(Math.max(...r.cells) - Math.min(...r.cells)).toBeLessThan(0.01) // todas as células iguais
  expect(Math.min(...r.cells)).toBeGreaterThanOrEqual(Math.max(...r.natural) - 0.5) // nenhum dígito vaza
  await app.close()
})

test('Já tenho o jogo: pasta errada avisa; pasta certa pula o download e fica pronto', async () => {
  const { app, page } = await launch() // sem magnet: também tem que funcionar
  const empty = mkdtempSync(join(tmpdir(), 'launcher-vazio-'))
  const root = mkdtempSync(join(tmpdir(), 'launcher-existente-'))
  // jogador escolhe a pasta de cima; o exe está numa subpasta
  mkdirSync(join(root, 'Scarlett'))
  writeFileSync(join(root, 'Scarlett', 'game_scarlett_master.exe'), '')

  const pick = (dir: string) =>
    app.evaluate(({ dialog }, d) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as unknown as typeof dialog.showOpenDialog
    }, dir)

  await pick(empty)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  // without the executable the launcher only runs the install steps there; with no plan either, it says why it stopped
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('error')
  await expect(page.locator('.subtitulo[role="alert"]')).toContainText('Não há install.json')
  await page.getByRole('button', { name: 'Cancelar download' }).click()
  await page.getByRole('button', { name: /Clique de novo/ }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('unconfigured')

  await pick(root)
  await page.getByRole('button', { name: /Já tenho o jogo/ }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('ready')
  await expect(page.locator('.cta')).toHaveText(/Jogar/)
  await expect(page.locator('.subtitulo')).toHaveText(`Usando o jogo em ${join(root, 'Scarlett')}`)
  await page.screenshot({ path: 'test-results/adopted.png' })

  // esquecer volta ao início sem apagar o exe
  await page.getByRole('button', { name: 'Configurações' }).click()
  await page.getByRole('button', { name: /Esquecer esta instalação/ }).click()
  await expect.poll(() => page.locator('.palco').getAttribute('data-fase')).toBe('unconfigured')
  expect(existsSync(join(root, 'Scarlett', 'game_scarlett_master.exe'))).toBe(true)
  await app.close()
})

test('com magnet de teste fica pronto para baixar e abre a gaveta', async () => {
  const { app, page } = await launch({ LAUNCHER_TEST_MAGNET: '1' })
  await expect(page.locator('.cta')).toHaveText(/Baixar o jogo/)
  // magnet sem xl: mostra a estimativa do game.config, marcada como aproximada
  await expect(page.locator('.disk-legend')).toContainText('O jogo: ~208 GB')
  await expect(page.locator('.subtitulo')).toContainText('cerca de 208 GB só do jogo')
  await page.screenshot({ path: 'test-results/idle.png' })
  await page.getByRole('button', { name: 'Configurações' }).click()
  await expect(page.locator('.gaveta')).toHaveAttribute('data-aberta', 'true')
  await page.screenshot({ path: 'test-results/drawer.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.gaveta')).not.toHaveAttribute('data-aberta', 'true')
  await app.close()
})

test('ao abrir mostra o convite de apoio; Esc fecha', async () => {
  const { app, page } = await launch({ LAUNCHER_NO_SUPPORT_POPUP: '0' })
  const popup = page.locator('.popup')
  await expect(popup).toContainText('Curtindo o Ignite?')
  await expect(popup.getByRole('button', { name: /Me pague um café/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await app.close()
})

test('support popup: "don\'t show again" lasts until Ignite is updated', async () => {
  const data = mkdtempSync(join(tmpdir(), 'launcher-support-'))
  const open = async (shown: boolean): Promise<{ app: ElectronApplication; page: Page }> => {
    const app = await electron.launch({
      args: ['.', `--user-data-dir=${data}`],
      env: { ...process.env, LAUNCHER_SYSTEM_LOCALE: 'pt-BR', LAUNCHER_NO_SUPPORT_POPUP: '0', LAUNCHER_NO_PORTWATCH: '1', LAUNCHER_GITHUB_API: 'http://127.0.0.1:9' } as Record<string, string>
    })
    const page = await app.firstWindow()
    await page.waitForSelector('.comando')
    await expect(page.locator('.popup')).toHaveCount(shown ? 1 : 0)
    return { app, page }
  }
  const prefs = join(data, 'preferencias.json')

  const first = await open(true)
  await first.page.getByLabel('Não exibir mais').check()
  await expect(first.page.locator('.popup')).toBeVisible()
  await first.page.screenshot({ path: 'test-results/support.png' })
  await first.page.getByRole('button', { name: 'Agora não' }).last().click()
  await first.app.close()

  await (await open(false)).app.close()

  // the choice was made in another version: an update brings it back
  writeFileSync(prefs, JSON.stringify({ closeOnPlay: false, supportHiddenIn: '0.0.1' }))
  await (await open(true)).app.close()
})
