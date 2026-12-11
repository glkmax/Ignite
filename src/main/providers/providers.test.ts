import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, expandTokens, matchAsset, parseProvidersConfig } from './config'
import { hasUpdate, latestRelease, mapGithubReleases, pickAsset, visibleReleases } from './releases'

const ok = (extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ providers: [{ id: 'p-1', name: 'P1', repo: 'dono/repo', play: '{port}\\jogar.bat', ...extra }] })

describe('parseProvidersConfig', () => {
  it('aceita o mínimo e aplica padrões', () => {
    const [p] = parseProvidersConfig(ok())
    expect(p).toMatchObject({ id: 'p-1', asset: '*.zip', setup: [], updateAsset: null, preserve: [], description: '' })
    expect(p.play).toEqual([{ run: '{port}\\jogar.bat', args: [], cwd: null, console: false, env: {}, label: '', admin: false, optional: false, once: false, gpu: null, ini: null, clancy: null }])
  })
  it('aponta o campo errado na mensagem', () => {
    expect(() => parseProvidersConfig(ok({ repo: 'http://git.exemplo.com/dono/repo' }))).toThrow(/provider "p-1"\.repo/)
    expect(() => parseProvidersConfig(ok({ play: { args: [] } }))).toThrow(/play\.run: obrigatório/)
    expect(() => parseProvidersConfig('{"providers": [{"id": "A B"}]}')).toThrow(/providers\[0\]\.id/)
    expect(() => parseProvidersConfig('{ nada')).toThrow(/não é um JSON válido/)
    // caminho com barra simples: a mensagem ensina a corrigir
    expect(() => parseProvidersConfig('{"providers": [{"id": "a", "play": "{port}\\jogar.bat"}]}')).toThrow(/barra dobrada/)
  })
  it('settings.ini dos gráficos: dentro do port ou na pasta dele no AppData, terminando em .ini', () => {
    expect(parseProvidersConfig(ok())[0].graphics).toBeNull()
    expect(parseProvidersConfig(ok({ graphics: '{port}\\data\\7952987A\\settings.ini' }))[0].graphics).toBe('{port}/data/7952987A/settings.ini')
    expect(parseProvidersConfig(ok({ graphics: '{localappdata}/victory/data/settings.ini' }))[0].graphics).toBe('{localappdata}/victory/data/settings.ini')
    for (const bad of ['{game}/settings.ini', '{port}/../settings.ini', '{port}/data/settings.txt', '{appdata}/settings.ini', 'C:/x/settings.ini']) {
      expect(() => parseProvidersConfig(ok({ graphics: bad })), bad).toThrow(/graphics/)
    }
  })
  it('providers.json: todo port com saves declara o settings.ini ao lado da pasta de saves', () => {
    const list = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    for (const p of list.filter((x) => x.saves)) expect(p.graphics, p.id).toBe(p.saves!.replace(/\/saves$/, '/settings.ini'))
  })
  it('providers.json: o Clancy, fora do PortWatch, é a escolha do dev; os outros não', () => {
    const list = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    expect(list.filter((p) => p.devPick).map((p) => p.id)).toEqual(['clancy'])
  })
  it('recusa id repetido', () => {
    const p = { id: 'x', name: 'X', repo: 'a/b', play: 'a.exe' }
    expect(() => parseProvidersConfig(JSON.stringify({ providers: [p, p] }))).toThrow(/repetido/)
  })
})

describe('marcadores e curinga', () => {
  const ctx = { game: 'C:\\Jogo', exe: 'C:\\Jogo\\g.exe', port: 'C:\\ports\\p-1', ports: 'C:\\ports', appdata: 'C:\\Users\\eu\\AppData\\Roaming', localappdata: 'C:\\Users\\eu\\AppData\\Local' }
  it('expande {game} {exe} {port} {ports}', () => {
    expect(expandTokens('{port}\\run.bat', ctx)).toBe('C:\\ports\\p-1\\run.bat')
    const base = { label: '', admin: false, optional: false, once: false, gpu: null, ini: null, clancy: null }
    const a = expandAction({ run: '{exe}', args: ['--dir={game}'], cwd: '{ports}', console: false, env: { X: '{port}' }, ...base }, ctx)
    expect(a).toEqual({ run: 'C:\\Jogo\\g.exe', args: ['--dir=C:\\Jogo'], cwd: 'C:\\ports', console: false, env: { X: 'C:\\ports\\p-1' }, ...base })
  })
  it('marcador desconhecido é erro', () => {
    expect(() => expandTokens('{provider}\\a.bat', ctx)).toThrow(/marcador desconhecido \{provider\}/)
  })
  it('curinga * e ? sem diferenciar maiúsculas', () => {
    expect(matchAsset('*.zip', 'Port-v1.2.ZIP')).toBe(true)
    expect(matchAsset('*-win64.zip', 'port-linux.zip')).toBe(false)
    expect(matchAsset('port-v?.zip', 'port-v3.zip')).toBe(true)
    expect(matchAsset('a+b(1).zip', 'a+b(1).zip')).toBe(true)
  })
})

describe('releases', () => {
  const api = [
    { tag_name: 'v1.1.0-beta', prerelease: true, published_at: '2026-03-01T00:00:00Z', assets: [{ name: 'p.zip', browser_download_url: 'u3', size: 3 }] },
    { tag_name: 'v1.0.0', name: 'Versão 1', prerelease: false, published_at: '2026-02-01T00:00:00Z', assets: [{ name: 'p.zip', browser_download_url: 'u2', size: 2 }] },
    { tag_name: 'v0.9.0', prerelease: false, published_at: '2026-01-01T00:00:00Z', assets: [] },
    { tag_name: 'rascunho', draft: true, published_at: '2026-04-01T00:00:00Z' }
  ]
  const list = mapGithubReleases(api)
  it('ignora rascunho e ordena pela data', () => {
    expect(list.map((r) => r.tag)).toEqual(['v1.1.0-beta', 'v1.0.0', 'v0.9.0'])
    expect(list[1].name).toBe('Versão 1')
    expect(list[0].name).toBe('v1.1.0-beta')
  })
  it('pre-release só aparece com a caixa marcada', () => {
    expect(visibleReleases(list, false).map((r) => r.tag)).toEqual(['v1.0.0', 'v0.9.0'])
    expect(latestRelease(list, false)?.tag).toBe('v1.0.0')
    expect(latestRelease(list, true)?.tag).toBe('v1.1.0-beta')
  })
  it('avisa atualização só para versão mais nova', () => {
    const v09 = { tag: 'v0.9.0', publishedAt: '2026-01-01T00:00:00Z' }
    const beta = { tag: 'v1.1.0-beta', publishedAt: '2026-03-01T00:00:00Z' }
    expect(hasUpdate(v09, latestRelease(list, false))).toBe(true)
    expect(hasUpdate(beta, latestRelease(list, false))).toBe(false) // estável mais velha que a beta instalada
    expect(hasUpdate(null, latestRelease(list, false))).toBe(false)
  })
  it('escolhe o arquivo pelo curinga', () => {
    expect(pickAsset(list[1], '*.zip')?.url).toBe('u2')
    expect(pickAsset(list[2], '*.zip')).toBeNull()
  })
})

describe('passo só para uma placa', () => {
  it('lê gpu no passo e recusa valor inválido', () => {
    const [c] = parseProvidersConfig(
      JSON.stringify([{ id: 'c', name: 'C', repo: 'a/b', setup: [{ run: '{port}/x.exe', gpu: 'nvidia', admin: true }], play: '{port}/y.exe' }])
    )
    expect(c.setup[0].gpu).toBe('nvidia')
    expect(c.play[0].gpu).toBeNull()
    expect(() =>
      parseProvidersConfig(JSON.stringify([{ id: 'c', name: 'C', repo: 'a/b', setup: [{ run: 'x.exe', gpu: 'intel' }], play: 'y.exe' }]))
    ).toThrow(/setup.*gpu/)
  })
})
