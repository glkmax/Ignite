import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseProvidersConfig } from './config'
import { KEEP_AUTO, replaceDir, SaveStore, summarize } from './saves'

function pasta(files: Record<string, string>): string {
  const d = mkdtempSync(join(tmpdir(), 'saves-'))
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(join(d, f, '..'), { recursive: true })
    writeFileSync(join(d, f), body)
  }
  return d
}

describe('saves', () => {
  it('resume arquivos e tamanho; pasta vazia ou inexistente = sem saves', async () => {
    expect(await summarize(pasta({ 'a.sav': '123', 'slot/b.sav': '45' }))).toMatchObject({ files: 2, size: 5 })
    expect(await summarize(pasta({}))).toBeNull()
    expect(await summarize(join(tmpdir(), 'nao-existe-saves-xyz'))).toBeNull()
  })

  it('troca o conteúdo da pasta inteira (o que só existia no destino sai)', async () => {
    const src = pasta({ 'slot1.sav': 'novo' })
    const dest = pasta({ 'slot1.sav': 'velho', 'slot2.sav': 'só aqui' })
    await replaceDir(src, dest)
    expect(readFileSync(join(dest, 'slot1.sav'), 'utf8')).toBe('novo')
    expect(existsSync(join(dest, 'slot2.sav'))).toBe(false)
    expect(existsSync(`${dest}.launcher-novo`)).toBe(false)
    expect(existsSync(`${dest}.launcher-velho`)).toBe(false)
  })

  it('guarda cópias com port e versão, lista a mais nova primeiro e devolve os arquivos', async () => {
    const store = new SaveStore(mkdtempSync(join(tmpdir(), 'copias-')))
    const saves = pasta({ 'slot1.sav': 'v1' })
    const a = await store.create(saves, { portId: 'larp-nvidia', portName: 'Larp (NVIDIA)', tag: 'v1.0.0', reason: 'update', note: 'antes de atualizar para v1.1.0' }, 1000)
    writeFileSync(join(saves, 'slot1.sav'), 'v2')
    const b = await store.create(saves, { portId: 'clancy', portName: 'Clancy', tag: 'v1.6.2', reason: 'manual', note: 'guardada por você' }, 2000)
    expect((await store.list()).map((c) => c.key)).toEqual([b!.key, a!.key])
    expect(a).toMatchObject({ portId: 'larp-nvidia', tag: 'v1.0.0', files: 1, size: 2 })
    expect(readFileSync(join(store.filesOf(a!.key), 'slot1.sav'), 'utf8')).toBe('v1')
    // sem saves, não cria cópia vazia
    expect(await store.create(pasta({}), { portId: 'clancy', portName: 'Clancy', tag: null, reason: 'manual', note: '' })).toBeNull()
    await store.remove(a!.key)
    expect((await store.list()).map((c) => c.key)).toEqual([b!.key])
  })

  it(`automáticas: guarda só as ${KEEP_AUTO} mais novas por port; as do jogador ficam`, async () => {
    const store = new SaveStore(mkdtempSync(join(tmpdir(), 'copias-')))
    const saves = pasta({ 'slot1.sav': 'x' })
    await store.create(saves, { portId: 'clancy', portName: 'Clancy', tag: 'v1', reason: 'manual', note: '' }, 1)
    for (let i = 0; i < KEEP_AUTO + 3; i++) await store.create(saves, { portId: 'clancy', portName: 'Clancy', tag: `v${i}`, reason: 'update', note: '' }, 10 + i)
    const list = await store.list()
    expect(list.filter((c) => c.reason === 'update')).toHaveLength(KEEP_AUTO)
    expect(list.filter((c) => c.reason === 'manual')).toHaveLength(1)
    expect(list.find((c) => c.tag === 'v0')).toBeUndefined() // a mais velha saiu
  })

  it('recusa chave de cópia que sai da pasta', () => {
    const store = new SaveStore(mkdtempSync(join(tmpdir(), 'copias-')))
    for (const k of ['../fora', 'clancy/../../x', 'clancy/a\\..\\b', 'CLANCY/x']) expect(() => store.filesOf(k)).toThrow('inválida')
  })
})

describe('"saves" no providers.json', () => {
  const base = (saves: unknown): string => JSON.stringify({ providers: [{ id: 'p', name: 'P', repo: 'a/b', play: '{port}/x.exe', saves }] })
  it('aceita pasta dentro do port, com \\ ou /', () => {
    expect(parseProvidersConfig(base('{port}\\data\\7952987A\\saves'))[0].saves).toBe('{port}/data/7952987A/saves')
    expect(parseProvidersConfig(base(undefined))[0].saves).toBeNull()
  })
  it('recusa pasta fora do port (trazer saves apaga o conteúdo dela)', () => {
    for (const bad of ['{game}/saves', 'C:/saves', '{port}/../outro', '{port}']) expect(() => parseProvidersConfig(base(bad))).toThrow('dentro do port')
  })
  it('os ports reais declaram data\\7952987A\\saves', () => {
    const real = parseProvidersConfig(readFileSync(join(__dirname, '../../../resources/providers/providers.json'), 'utf8'))
    expect(real.map((p) => [p.id, p.saves])).toEqual([
      ['larp-nvidia', '{port}/data/7952987A/saves'],
      ['larp-amd', '{port}/data/7952987A/saves'],
      ['larp-neo-nvidia', '{port}/LarpNeo/data/7952987A/saves'],
      ['larp-neo-amd', '{port}/LarpNeo/data/7952987A/saves'],
      ['clancy', '{port}/data/7952987A/saves'],
      ['vodka', '{appdata}/app.skuza.vodka/data/7952987A/saves'],
      ['minixs', '{localappdata}/victory/data/7952987A/saves'],
      ['mothercore', '{port}/data/7952987A/saves'],
      ['victory-bogdy', '{localappdata}/VIctoryBogdy/data/7952987A/saves']
    ])
  })
})
