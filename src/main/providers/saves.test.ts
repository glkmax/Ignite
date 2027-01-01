import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseProvidersConfig } from './config'
import { KEEP_AUTO, parseSaveHeader, parseSaveProgress, replaceDir, SaveStore, summarize } from './saves'

/** Header as the game writes it: Unix seconds at 0x10, UTF-16 name from 0x24, 296 bytes. */
function saveHeader(title: string, secs: number): Buffer {
  const b = Buffer.alloc(296)
  b.writeUInt32LE(6, 0)
  b.writeUInt32LE(secs, 0x10)
  b.write(title, 0x24, 'utf16le')
  return b
}

/** Head of the save data file ("0"): "ASAV", then the completion float32 at 0x158, then the compressed body. */
function saveData(progress: number): Buffer {
  const b = Buffer.alloc(0x400)
  b.write('ASAV', 0, 'latin1')
  b.writeFloatLE(progress, 0x158)
  return b
}

function pasta(files: Record<string, string | Buffer>): string {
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

  it('reads the mission and save time from the slot header', () => {
    // 1797024752 = 2026-12-11 21:32:32 UTC
    expect(parseSaveHeader(saveHeader('(Salvamento automático) Don sumiu', 1797024752))).toEqual({
      title: 'Don sumiu',
      auto: true,
      savedAt: 1797024752000,
      progress: null
    })
    expect(parseSaveHeader(saveHeader('Curtindo a liberdade', 1797024752))).toMatchObject({ title: 'Curtindo a liberdade', auto: false })
    // an implausible date becomes null; no name or a short file is not a header
    expect(parseSaveHeader(saveHeader('Feng Shui', 12345))).toMatchObject({ title: 'Feng Shui', savedAt: null })
    expect(parseSaveHeader(saveHeader('', 1797024752))).toBeNull()
    expect(parseSaveHeader(Buffer.from('ASAV'))).toBeNull()
  })

  it('reads the game completion from the head of the save data file', () => {
    expect(parseSaveProgress(saveData(48.51))).toBe(48.51)
    expect(parseSaveProgress(saveData(16.83))).toBe(16.83)
    expect(parseSaveProgress(saveData(0))).toBe(0)
    // not a percentage, another format, or too short
    expect(parseSaveProgress(saveData(250))).toBeNull()
    expect(parseSaveProgress(saveData(Number.NaN))).toBeNull()
    expect(parseSaveProgress(Buffer.concat([Buffer.from('XSAV'), saveData(48.51).subarray(4)]))).toBeNull()
    expect(parseSaveProgress(Buffer.from('ASAV'))).toBeNull()
  })

  it('summary point comes from the last saved slot, using each slot highest version', async () => {
    const base = '0009000000000001/00000000-0000-0000-0000-00007952987a'
    const d = pasta({
      [`${base}/SARC0000~aa/v11/1`]: saveHeader('Construindo uma vida', 1797010000),
      [`${base}/SARC0000~aa/v12/1`]: saveHeader('Curtindo a liberdade', 1797020000),
      [`${base}/SARC0015~bb/v9/1`]: saveHeader('(Salvamento automático) BuckMe', 1797090000),
      [`${base}/SARC0015~bb/v246/1`]: saveHeader('(Salvamento automático) Don sumiu', 1797024752),
      [`${base}/SARC0015~bb/v246/0`]: saveData(19.8),
      [`${base}/SARC0015~bb/v9/0`]: saveData(31.5),
      [`${base}/Player~cc/v35/1`]: saveHeader('Player', 1797099999)
    })
    // SARC0015 v9 has the newest date but is not the version the game loads; Player is not a save slot
    expect((await summarize(d))?.point).toEqual({ title: 'Don sumiu', auto: true, savedAt: 1797024752000, progress: 19.8 })
    // a data file in another format leaves the completion out
    const other = pasta({ [`${base}/SARC0000~aa/v1/1`]: saveHeader('Feng Shui', 1797010000), [`${base}/SARC0000~aa/v1/0`]: 'dados' })
    expect((await summarize(other))?.point).toMatchObject({ title: 'Feng Shui', progress: null })
    expect((await summarize(pasta({ 'slot1.sav': 'x' })))?.point).toBeNull()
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
      ['victory-bogdy', '{localappdata}/VIctoryBogdy/data/7952987A/saves'],
      ['larp-more-better', '{port}/data/7952987A/saves'],
      ['darner', '{localappdata}/darner/data/7952987A/saves'],
      ['tequila', '{appdata}/app.tequila.launcher/data/7952987A/saves'],
      ['vodka-continued', '{appdata}/app.skuza.vodka/data/7952987A/saves'],
      ['suspect', '{localappdata}/Suspect/native/home/data/7952987A/saves']
    ])
  })
})
