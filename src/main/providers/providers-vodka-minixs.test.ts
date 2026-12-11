import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandAction, matchAsset, parseProvidersConfig } from './config'
import { extractInto, isArchiveName } from './extract'
import { setIniKeys, setJsonText } from './ini'
import { displayPath, SaveStore } from './saves'

// o providers.json que vai no launcher, não um exemplo
const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
const vodka = real.find((p) => p.id === 'vodka')!
const minixs = real.find((p) => p.id === 'minixs')!
const ctx = { game: 'D:\\Jogos\\GTA VI', exe: 'D:\\Jogos\\GTA VI\\game_scarlett_master.exe', port: 'D:\\Ports\\vodka', ports: 'D:\\Ports', appdata: 'C:\\Users\\eu\\AppData\\Roaming', localappdata: 'C:\\Users\\eu\\AppData\\Local' }

describe('passo json (setup/beforePlay)', () => {
  const ok = (extra: Record<string, unknown>): string =>
    JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/repo', play: 'a.exe', ...extra }] })
  it('lê "json" + "set" e recusa junto com run/ini ou em play', () => {
    const [p] = parseProvidersConfig(ok({ setup: { json: '{port}/c.json', set: { 'paths.gameDir': '{game}' } } }))
    expect(p.setup[0]).toMatchObject({ run: '', ini: { format: 'json', file: '{port}/c.json', set: { 'paths.gameDir': '{game}' } } })
    expect(() => parseProvidersConfig(ok({ setup: { json: 'c.json', run: 'a.exe', set: { a: 'b' } } }))).toThrow(/json/)
    expect(() => parseProvidersConfig(ok({ setup: { json: 'c.json', ini: 'c.ini', set: { a: 'b' } } }))).toThrow(/json/)
    expect(() => parseProvidersConfig(ok({ play: { json: 'c.json', set: { a: 'b' } } }))).toThrow(/setup/)
    expect(() => parseProvidersConfig(ok({ setup: { json: 'c.json' } }))).toThrow(/set/)
  })
  it('grava chaves com ponto dentro dos objetos, mantendo o resto', () => {
    const before = '{\n  "paths": {\n    "gameDir": "C:\\\\velho",\n    "bindings": ""\n  },\n  "theme": {\n    "preset": "paper"\n  }\n}\n'
    const after = JSON.parse(setJsonText(before, { 'paths.gameDir': 'D:\\Jogo', 'launch.console': 'series-s' }))
    expect(after).toEqual({ paths: { gameDir: 'D:\\Jogo', bindings: '' }, theme: { preset: 'paper' }, launch: { console: 'series-s' } })
  })
  it('arquivo novo, BOM e CRLF', () => {
    expect(setJsonText('', { 'a.b': 'c' })).toBe('{\n  "a": {\n    "b": "c"\n  }\n}\n')
    expect(setJsonText('\uFEFF{"x":1}\r\n', { y: 'z' })).toBe('{\r\n  "x": 1,\r\n  "y": "z"\r\n}\r\n')
  })
  it('JSON estragado dá erro em vez de apagar as configurações', () => {
    expect(() => setJsonText('{ não é json', { a: 'b' }, 'c.json')).toThrow(/c\.json/)
    expect(() => setJsonText('[1, 2]', { a: 'b' })).toThrow(/object/)
  })
})

describe('provider VODKA (providers.json real)', () => {
  it('só NVIDIA, zip da release (não o SHA256SUMS), GitHub com o espelho do gtahub de reserva', () => {
    expect(vodka.gpu).toBe('nvidia')
    expect(matchAsset(vodka.asset, 'vodka-win64.zip')).toBe(true)
    expect(matchAsset(vodka.asset, 'SHA256SUMS.txt')).toBe(false)
    expect(vodka.sources.map((s) => s.key)).toEqual(['skuza-oss/vodka', 'git.gtahub.st/skuza/vodka'])
  })
  it('o launcher do VODKA abre já com o jogo, o vodka.exe e os dados na pasta do port', async () => {
    expect(vodka.play).toHaveLength(1)
    expect(vodka.play[0].run).toBe('{port}/vodka-launcher.exe')
    // o launcher-config.json ao lado do vodka-launcher.exe deixa o launcher dele em modo portátil (main.rs)
    const step = expandAction(vodka.beforePlay[0], ctx)
    expect(step.ini?.file).toBe('D:\\Ports\\vodka\\launcher-config.json')
    const dir = mkdtempSync(join(tmpdir(), 'vodka-'))
    const file = join(dir, 'launcher-config.json')
    writeFileSync(file, JSON.stringify({ paths: { gameDir: 'C:\\outro', bindings: '' }, launch: { console: 'series-x', rt: 'off' } }, null, 2))
    await setIniKeys(file, step.ini!.set, 'json')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      paths: {
        gameDir: 'D:\\Jogos\\GTA VI',
        larpExe: 'D:\\Ports\\vodka\\vodka.exe',
        dataDir: 'C:\\Users\\eu\\AppData\\Roaming\\app.skuza.vodka\\data',
        cacheDir: 'D:\\Ports\\vodka\\cache',
        bindings: ''
      },
      launch: { console: 'series-x', rt: 'off' }
    })
    expect(vodka.setup).toEqual(vodka.beforePlay)
  })
  it('atualizar mantém configuração, saves, cache e runtimes baixados', () => {
    for (const k of ['launcher-config.json', 'data', 'cache', 'D3D12', 'dlss', 'streamline', 'mfg', 'fsr', 'xess', 'dlss-int8']) expect(vodka.preserve).toContain(k)
    // OptiScaler instalado à mão como proxy dxgi.dll ao lado do vodka.exe
    for (const k of ['dxgi.dll', 'OptiScaler.ini']) expect(vodka.preserve).toContain(k)
    // saves na pasta do launcher do VODKA fora do modo portátil (%APPDATA%\app.skuza.vodka): os mesmos de quem já jogava nele
    expect(vodka.saves).toBe('{appdata}/app.skuza.vodka/data/7952987A/saves')
  })
})

describe('provider MiniXS (providers.json real)', () => {
  it('serve em NVIDIA e AMD; a release é o MiniXS.exe solto', () => {
    expect(minixs.gpu).toBeNull()
    expect(matchAsset(minixs.asset, 'MiniXS.exe')).toBe(true)
    expect(matchAsset(minixs.asset, 'MiniXS.exe.sha256')).toBe(false)
  })
  it('setup baixa o D3D12 (obrigatório), DLSS ou FSR conforme a placa e o shader heap da NVIDIA', () => {
    expect(minixs.setup.map((a) => [a.args[0], a.gpu, a.optional])).toEqual([
      ['get-d3d12', null, false],
      ['get-dlss', 'nvidia', true],
      ['get-fsr', 'amd', true],
      ['nv-profile', 'nvidia', true]
    ])
    expect(minixs.setup[3]).toMatchObject({ admin: true, once: true })
    // sem --dir, o DLSS e o FSR iriam para %LOCALAPPDATA%\victory e ficariam lá ao remover o port
    expect(minixs.setup[1].args).toEqual(['get-dlss', '--dir', '{port}\\dlss'])
    expect(minixs.setup[2].args).toEqual(['get-fsr', '--dir', '{port}\\fsr'])
  })
  it('joga direto em Series X ou S; saves na pasta padrão do MiniXS, cache na do port', () => {
    const [x, s] = minixs.play.map((a) => expandAction(a, { ...ctx, port: 'D:\\Ports\\minixs' }))
    expect([x.label, s.label]).toEqual(['Series X', 'Series S'])
    expect(x.args).toEqual(['play', 'D:\\Jogos\\GTA VI\\game_scarlett_master.exe'])
    expect(s.args).toEqual(['play', 'D:\\Jogos\\GTA VI\\game_scarlett_master.exe', '--series-s'])
    // sem LARP_DATA_DIR, o MiniXS grava em %LOCALAPPDATA%\victory\data, como o MiniXS-Launcher
    expect(x.env).toEqual({ LARP_CACHE_DIR: 'D:\\Ports\\minixs\\cache' })
    expect(minixs.saves).toBe('{localappdata}/victory/data/7952987A/saves')
    // a doc do MiniXS: saves\ e storage\ andam juntos, senão o save abre vazio ou o jogo trava
    expect(minixs.savesWith).toEqual(['storage'])
  })
})

describe('release com arquivo solto (sem zip)', () => {
  it('reconhece o que é compactado', () => {
    for (const n of ['a.zip', 'a.7z', 'a.tar.gz', 'A.ZIP', 'a.tgz']) expect(isArchiveName(n)).toBe(true)
    for (const n of ['MiniXS.exe', 'tool.dll', 'readme']) expect(isArchiveName(n)).toBe(false)
  })
  it('instala o .exe com o nome da release, sem tocar no que o port baixou depois', async () => {
    const root = mkdtempSync(join(tmpdir(), 'solto-'))
    const download = join(root, 'minixs-123.exe')
    const port = join(root, 'port')
    writeFileSync(download, 'v2.1.1')
    mkdirSync(join(port, 'D3D12'), { recursive: true })
    writeFileSync(join(port, 'D3D12', 'D3D12Core.dll'), 'sdk')
    const files = await extractInto(download, join(root, 'staging'), port, minixs.preserve, 'MiniXS.exe')
    expect(files).toEqual(['MiniXS.exe'])
    expect(readFileSync(join(port, 'MiniXS.exe'), 'utf8')).toBe('v2.1.1')
    expect(readFileSync(join(port, 'D3D12', 'D3D12Core.dll'), 'utf8')).toBe('sdk')
    expect(existsSync(join(root, 'staging'))).toBe(false)
  })
})

describe('pasta de saves no AppData', () => {
  const ok = (saves: string): string => JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/repo', play: 'a.exe', saves }] })
  it('aceita {port}/…, {appdata}/x/… e {localappdata}/x/…', () => {
    expect(parseProvidersConfig(ok('{localappdata}\\victory\\data\\saves'))[0].saves).toBe('{localappdata}/victory/data/saves')
    expect(parseProvidersConfig(ok('{appdata}/app/saves'))[0].saves).toBe('{appdata}/app/saves')
    expect(parseProvidersConfig(ok('{port}/saves'))[0].saves).toBe('{port}/saves')
  })
  it('recusa a raiz do AppData, um nível só, "..", outros marcadores e caminhos absolutos', () => {
    for (const bad of ['{appdata}', '{localappdata}/victory', '{appdata}/a/../../x', '{game}/saves', 'C:/saves', '{ports}/a/b'])
      expect(() => parseProvidersConfig(ok(bad)), bad).toThrow(/saves/)
  })
  it('mostra o caminho com %LOCALAPPDATA%, ou relativo ao port', () => {
    const roots = { LOCALAPPDATA: 'C:\\Users\\eu\\AppData\\Local', APPDATA: 'C:\\Users\\eu\\AppData\\Roaming' }
    expect(displayPath('C:\\Users\\eu\\AppData\\Local\\victory\\data\\7952987A\\saves', 'D:\\Ports\\minixs', roots)).toBe('%LOCALAPPDATA%\\victory\\data\\7952987A\\saves')
    expect(displayPath('D:\\Ports\\p\\data\\saves', 'D:\\Ports\\p', roots)).toBe('data\\saves')
  })
})

describe('pastas que andam junto dos saves (savesWith)', () => {
  const ok = (extra: Record<string, unknown>): string =>
    JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'dono/repo', play: 'a.exe', ...extra }] })
  it('só nomes de pasta, e só com "saves"', () => {
    expect(parseProvidersConfig(ok({ saves: '{port}/d/saves', savesWith: ['storage', 'storage'] }))[0].savesWith).toEqual(['storage'])
    expect(parseProvidersConfig(ok({}))[0].savesWith).toEqual([])
    expect(() => parseProvidersConfig(ok({ savesWith: ['storage'] }))).toThrow(/saves/)
    for (const bad of ['a/b', '..', 'saves', 'copia.json', ''])
      expect(() => parseProvidersConfig(ok({ saves: '{port}/d/saves', savesWith: [bad] })), bad).toThrow(/savesWith/)
  })
  it('a cópia guarda o storage ao lado dos saves', async () => {
    const root = mkdtempSync(join(tmpdir(), 'with-'))
    const title = join(root, '7952987A')
    mkdirSync(join(title, 'saves', 'slot'), { recursive: true })
    mkdirSync(join(title, 'storage'), { recursive: true })
    writeFileSync(join(title, 'saves', 'slot', 'a.bin'), 'save')
    writeFileSync(join(title, 'storage', 'perfil.bin'), 'storage')
    writeFileSync(join(title, 'settings.ini'), 'não vai')
    const store = new SaveStore(join(root, 'copias'))
    const copy = (await store.create(join(title, 'saves'), { portId: 'minixs', portName: 'MiniXS', tag: 'v2.1.1', reason: 'manual', note: '' }, 1, ['storage', 'nao-existe']))!
    const files = store.filesOf(copy.key)
    expect(readFileSync(join(files, 'slot', 'a.bin'), 'utf8')).toBe('save')
    // ao lado de <cópia>/saves, como no port: trazer de volta acha o storage do mesmo jeito
    expect(readFileSync(join(files, '..', 'storage', 'perfil.bin'), 'utf8')).toBe('storage')
    expect(existsSync(join(files, '..', 'settings.ini'))).toBe(false)
    expect(existsSync(join(files, '..', 'nao-existe'))).toBe(false)
  })
})
