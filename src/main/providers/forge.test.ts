import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseProvidersConfig, parseRepo } from './config'
import { checksumAssets, checksumFor, mapGithubReleases, pickChecksumAsset } from './releases'
import { setLocale } from '../../shared/i18n'

describe('repositório fora do GitHub (Gitea/Forgejo)', () => {
  it('"dono/nome" e github.com = GitHub; outro servidor = Gitea', () => {
    expect(parseRepo('ka1qux/clancy-larp')).toEqual({
      key: 'ka1qux/clancy-larp',
      source: { kind: 'github', origin: 'https://github.com', path: 'ka1qux/clancy-larp', web: 'https://github.com/ka1qux/clancy-larp' }
    })
    expect(parseRepo('https://github.com/ka1qux/clancy-larp/releases')?.key).toBe('ka1qux/clancy-larp')
    expect(parseRepo('https://git.gtahub.st/gamingwithhomie69/larpcity/releases')).toEqual({
      key: 'git.gtahub.st/gamingwithhomie69/larpcity',
      source: { kind: 'gitea', origin: 'https://git.gtahub.st', path: 'gamingwithhomie69/larpcity', web: 'https://git.gtahub.st/gamingwithhomie69/larpcity' }
    })
    expect(parseRepo('https://git.exemplo.com/dono/port.git/')?.source.path).toBe('dono/port')
  })
  it('recusa http (fora de 127.0.0.1), senha na URL e caminho que não é dono/nome', () => {
    for (const bad of ['http://git.exemplo.com/a/b', 'https://u:s@git.exemplo.com/a/b', 'https://git.exemplo.com/a', 'https://git.exemplo.com/a/b/c', 'ftp://x/a/b', 'só texto'])
      expect(parseRepo(bad)).toBeNull()
    expect(parseRepo('http://127.0.0.1:4000/a/b')?.source.kind).toBe('gitea')
  })
  it('o Larp do providers.json real: GitHub principal, git.larpcity.xyz e git.gtahub.st reservas; o Clancy só no GitHub', () => {
    const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    const by = Object.fromEntries(real.map((p) => [p.id, p.sources.map((s) => s.source)]))
    for (const id of ['larp-nvidia', 'larp-amd']) {
      expect(by[id].map((s) => s.kind)).toEqual(['github', 'gitea', 'gitea'])
      expect(by[id][0].path).toBe('larpcity/larp')
      expect(by[id][1]).toMatchObject({ origin: 'https://git.larpcity.xyz', path: 'larpcity/larp' })
      expect(by[id][2]).toMatchObject({ origin: 'https://git.gtahub.st', path: 'gamingwithhomie69/larpcity' })
    }
    for (const id of ['larp-neo-nvidia', 'larp-neo-amd']) {
      expect(by[id].map((s) => s.kind)).toEqual(['github', 'gitea'])
      expect(by[id][0].path).toBe('larpcity/larpcity-neo')
      expect(by[id][1]).toMatchObject({ origin: 'https://git.larpcity.xyz', path: 'larpcity/larpcity-neo' })
    }
    expect(by.clancy.map((s) => s.kind)).toEqual(['github'])
  })
  it('repo em lista: principal primeiro, reservas depois; recusa vazia, repetida ou item inválido', () => {
    const cfg = (repo: unknown): string => JSON.stringify({ providers: [{ id: 'p', name: 'P', repo, play: '{port}\\\\x.bat' }] })
    const [p] = parseProvidersConfig(cfg(['dono/port', 'https://git.exemplo.com/dono/port']))
    expect(p.repo).toBe('dono/port')
    expect(p.source.kind).toBe('github')
    expect(p.sources.map((s) => s.key)).toEqual(['dono/port', 'git.exemplo.com/dono/port'])
    expect(parseProvidersConfig(cfg('dono/port'))[0].sources).toHaveLength(1)
    expect(() => parseProvidersConfig(cfg([]))).toThrow(/lista de 1 a 5/)
    expect(() => parseProvidersConfig(cfg(['dono/port', 'https://github.com/Dono/Port']))).toThrow(/repetido/)
    expect(() => parseProvidersConfig(cfg(['dono/port', 'http://x.com/a/b']))).toThrow(/repo\[1\]/)
  })
  it('página da release só vale no mesmo servidor', () => {
    const api = [{ tag_name: 'v1', published_at: '2026-01-01', html_url: 'https://git.gtahub.st/a/b/releases/tag/v1', assets: [] }]
    expect(mapGithubReleases(api, 'https://git.gtahub.st')[0].url).toBe('https://git.gtahub.st/a/b/releases/tag/v1')
    expect(mapGithubReleases(api)[0].url).toBeNull()
  })
})

describe('soma SHA-256 da release', () => {
  const h = 'a'.repeat(64)
  const h2 = 'B'.repeat(64)
  const rel = (names: string[]) => ({ tag: 'v1', name: 'v1', publishedAt: '', prerelease: false, notes: '', url: null, assets: names.map((n) => ({ name: n, url: `u/${n}`, size: 1 })) })
  it('acha o .sha256 do próprio arquivo ou o SHA256SUMS', () => {
    expect(pickChecksumAsset(rel(['Clancy-1.6.2.zip', 'Clancy-1.6.2.zip.sha256']), 'Clancy-1.6.2.zip')?.name).toBe('Clancy-1.6.2.zip.sha256')
    expect(pickChecksumAsset(rel(['larp-FULL.zip', 'SHA256SUMS.txt']), 'larp-FULL.zip')?.name).toBe('SHA256SUMS.txt')
    expect(pickChecksumAsset(rel(['larp-FULL.zip']), 'larp-FULL.zip')).toBeNull()
    // LarpCity Neo: um arquivo de somas por pacote
    const neo = rel(['larpcity-neo-t6-windows-amd-FULL.zip', 'larpcity-neo-t6-windows-nvidia-FULL.zip', 'sha256-amd.txt', 'sha256.txt'])
    expect(checksumAssets(neo, 'larpcity-neo-t6-windows-amd-FULL.zip').map((a) => a.name)).toEqual(['sha256-amd.txt', 'sha256.txt'])
    const sums = '7f26eca0d2219733013378ad5270641dcea530711bb6adf8235ae0ec678a6362  larpcity-neo-t6-windows-nvidia-FULL.zip\n6b52fbb1a0f891acdb3f690442b13fd747c003d969cc11d44ce768eef6684ab0  LarpNeo/bin/larp.exe\n'
    expect(checksumFor(sums, 'larpcity-neo-t6-windows-nvidia-FULL.zip', false)).toBe('7f26eca0d2219733013378ad5270641dcea530711bb6adf8235ae0ec678a6362')
    expect(checksumFor(sums, 'larpcity-neo-t6-windows-amd-FULL.zip', false)).toBeNull()
  })
  it('lê o hash do arquivo certo na lista', () => {
    const sums = `${h}  larp-v1-windows-FULL.zip\r\n${h2} *larp-v1-windows-UPDATE.zip\n`
    expect(checksumFor(sums, 'larp-v1-windows-FULL.zip', false)).toBe(h)
    expect(checksumFor(sums, 'larp-v1-windows-update.zip', false)).toBe(h2.toLowerCase())
    expect(checksumFor(sums, 'outro.zip', false)).toBeNull()
    // .sha256 com só o hash
    expect(checksumFor(`${h}\n`, 'Clancy-1.6.2.zip', true)).toBe(h)
    expect(checksumFor(`${h}\n`, 'Clancy-1.6.2.zip', false)).toBeNull()
  })
})

describe('textos por idioma no providers.json (name, description, label)', () => {
  // o setup dos testes fixa pt-BR; cada teste que troca o idioma volta para ele
  afterEach(() => setLocale('pt-BR'))
  const cfg = (extra: Record<string, unknown>): string =>
    JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/port', play: '{port}/x.bat', ...extra }] })
  const both = { en: 'Play', 'pt-BR': 'Jogar' }

  it('texto simples vale para todos os idiomas', () => {
    setLocale('en')
    const [p] = parseProvidersConfig(cfg({ description: 'Igual sempre' }))
    expect(p.name).toBe('P')
    expect(p.description).toBe('Igual sempre')
  })
  it('objeto { en, pt-BR }: escolhe o idioma atual', () => {
    const extra = { name: { en: 'Port', 'pt-BR': 'Porte' }, description: both, play: [{ run: 'a.bat', label: both }, { run: 'b.bat', label: 'B' }] }
    setLocale('en')
    const en = parseProvidersConfig(cfg(extra))[0]
    expect([en.name, en.description, en.play[0].label, en.play[1].label]).toEqual(['Port', 'Play', 'Play', 'B'])
    setLocale('pt-BR')
    const pt = parseProvidersConfig(cfg(extra))[0]
    expect([pt.name, pt.description, pt.play[0].label]).toEqual(['Porte', 'Jogar', 'Jogar'])
  })
  it('sem o idioma atual, usa o inglês; sem inglês, o que houver', () => {
    setLocale('pt-BR')
    expect(parseProvidersConfig(cfg({ description: { en: 'Only English' } }))[0].description).toBe('Only English')
    setLocale('en')
    expect(parseProvidersConfig(cfg({ description: { 'pt-BR': 'Só português' } }))[0].description).toBe('Só português')
  })
  it('recusa idioma desconhecido, objeto vazio, lista, texto vazio ou que não é texto', () => {
    expect(() => parseProvidersConfig(cfg({ name: { en: 'P', fr: 'P' } }))).toThrow(/provider "p"\.name: idioma desconhecido "fr"/)
    expect(() => parseProvidersConfig(cfg({ name: {} }))).toThrow(/name: precisa ter o texto de pelo menos um idioma/)
    expect(() => parseProvidersConfig(cfg({ description: ['a'] }))).toThrow(/description: precisa ser texto ou objeto/)
    expect(() => parseProvidersConfig(cfg({ description: { en: '  ' } }))).toThrow(/description\.en: não pode ficar vazio/)
    expect(() => parseProvidersConfig(cfg({ play: { run: 'a.bat', label: { en: 1 } } }))).toThrow(/play\.label\.en: precisa ser texto/)
    setLocale('en')
    expect(() => parseProvidersConfig(cfg({ name: { es: 'P' } }))).toThrow(/unknown language "es" \(use "en", "pt-BR"\)/)
  })
  it('o providers.json real traz as descrições nos dois idiomas', () => {
    const file = readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8')
    setLocale('en')
    const en = parseProvidersConfig(file)
    setLocale('pt-BR')
    const pt = parseProvidersConfig(file)
    for (const [i, p] of en.entries()) {
      expect(p.description).toBeTruthy()
      expect(p.description).not.toBe(pt[i].description)
    }
    expect(pt.find((p) => p.id === 'clancy')?.description).toMatch(/^Port Clancy, com launcher próprio/)
  })
})

describe('Clancy no providers.json real', () => {
  it('três botões: o launcher do Clancy e jogar direto em Series X ou S, como o PLAY dele', () => {
    const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    const clancy = real.find((p) => p.id === 'clancy')!
    expect(clancy.play.map((a) => a.label)).toEqual(['Launcher do Clancy', 'Series X', 'Series S'])
    expect(clancy.play[0].run).toBe('{port}/Clancy Launcher.exe')
    expect(clancy.play[0].clancy).toBeNull()
    expect(clancy.play.slice(1).map((a) => [a.clancy, a.run])).toEqual([
      ['series-x', '{port}/bin/clancy.exe'],
      ['series-s', '{port}/bin/clancy.exe']
    ])
  })
  it('"clancy" só vale em play e só com series-x, series-s ou ini', () => {
    const cfg = (extra: object): string => JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/port', play: '{port}\\\\x.bat', ...extra }] })
    expect(() => parseProvidersConfig(cfg({ setup: { clancy: 'series-x' } }))).toThrow(/só vale em play/)
    expect(() => parseProvidersConfig(cfg({ play: { clancy: 'xbox' } }))).toThrow(/series-x/)
    expect(parseProvidersConfig(cfg({ play: { clancy: 'ini' } }))[0].play[0]).toMatchObject({ clancy: 'ini', run: '{port}/bin/clancy.exe' })
  })
})

describe('pacote de outro sistema', () => {
  const rel = (names: string[]) => ({ tag: 'v1', name: 'v1', publishedAt: '', prerelease: false, notes: '', url: null, assets: names.map((n) => ({ name: n, url: `u/${n}`, size: 1 })) })
  it('Clancy-*.zip não pega o pacote Linux; uma release só com ele fica sem arquivo do port', async () => {
    const { pickAsset } = await import('./releases')
    expect(pickAsset(rel(['Clancy-1.7.0-linux.zip', 'Clancy-1.7.0-linux.zip.sha256']), 'Clancy-*.zip')).toBeNull()
    expect(pickAsset(rel(['Clancy-1.7.0-linux.zip', 'Clancy-1.7.0.zip']), 'Clancy-*.zip')?.name).toBe('Clancy-1.7.0.zip')
    expect(pickAsset(rel(['Port_macOS_1.zip', 'port.darwin.zip', 'Port-mac.zip']), '*.zip')).toBeNull()
    // "mac" só como palavra: machine, amd e afins passam
    expect(pickAsset(rel(['machinima-1.zip']), '*.zip')?.name).toBe('machinima-1.zip')
    expect(pickAsset(rel(['larp-v1-windows-amd-FULL.zip']), 'larp-*-windows-amd-FULL.zip')).not.toBeNull()
    // o próprio curinga pede Linux: vale
    expect(pickAsset(rel(['Clancy-1.7.0-linux.zip']), 'Clancy-*-linux.zip')?.name).toBe('Clancy-1.7.0-linux.zip')
  })
  it('releases reais do Clancy: a v1.7.0-linux.1 não entra como versão', async () => {
    const { pickAsset } = await import('./releases')
    const linux = rel(['Clancy-1.7.0-linux.zip', 'Clancy-1.7.0-linux.zip.sha256'])
    const win = rel(['Clancy-1.7.0.zip', 'Clancy-1.7.0.zip.sha256'])
    const test = rel(['Clancy-1.7.1-test.1.zip', 'Clancy-1.7.1-test.1.zip.sha256'])
    expect([linux, win, test].map((r) => pickAsset(r, 'Clancy-*.zip')?.name ?? null)).toEqual([null, 'Clancy-1.7.0.zip', 'Clancy-1.7.1-test.1.zip'])
  })
})
