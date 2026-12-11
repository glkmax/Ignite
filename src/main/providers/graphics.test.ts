import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { accepted, CLANCY_CATALOG, machineKey, parseGraphics, parseValues, plan, readGraphics, setGraphicsText, snapshot, splitValue, VODKA_CATALOG, writeGraphics } from './graphics'

// recortes do settings.ini como os ports gravam (larp-hle/src/settings/file.rs default_text), já com escolhas feitas
const HEADER = `; The compatibility layer's settings for this title: the title's graphics settings, which the
; console build has no menu for, and the layer's own options.
;
; \`default\` leaves the title's own value (the layer's, for one of the layer's options): with every key at
; default this file changes nothing.
`
const LARP = `${HEADER}
; Settings whose effect was read in the title's code.
[picture]

; Resolution. The size of the picture the title draws.
; Values: default, 2160p, 1440p, 1080p, 936p, 720p. Takes effect at the next start (the title makes its window and back buffers at this size once, at start).
resolution = 1440p

; Upscaler. What answers the title's upscaler.
; Values: default, off, dlss, fsr, dittosr. Takes effect at once. LARP_UPSCALER wins over it.
upscaler = dittosr ; mine

; Frame generation. The pictures frame generation makes to each of the title's frames.
; Values: default, off, 2x, 3x, 4x, 5x, 6x. Takes effect at once.
frame_generation = 3x

; Sharpening. The upscaled picture's sharpening.
; Values: default, 0 to 100. Takes effect at once.
upscaler_sharpening = 40

; HUD scale. How big the HUD is.
; Values: default, 50, 75, 100, 125. Takes effect at once.
hud_scale = 75

; Stream budget. Memory for streamed textures, in MB.
; Values: default, 1000 to 16000. Takes effect at the next start.
stream_budget = 6000

; Untested: settings the title reads whose effect on this host is not known. Quality levels:
; low, medium, high, ultra.
[untested]

; Texture distance, buildings. How far building textures stay sharp.
; Values: default, 0.5, 0.75, 1, 1.5. Takes effect at once.
texture_distance_buildings = 0.75

; Layer settings read at startup.
[layer]

; Pipeline cache folder.
; Values: default, a folder's path. Takes effect at the next start. LARP_PIPELINE_CACHE_DIR wins over it.
pipeline_cache_dir = "D:\\Cache #1"
`

// o VODKA: XeSS no lugar do DittoSR, frame generation só até 4x, sem HUD scale
const VODKA = `${HEADER}
[picture]

; Resolution. The size of the picture the title draws.
; Values: default, 2160p, 1440p, 1080p, 720p. Takes effect at the next start.
resolution = default

; Upscaler. What answers the title's upscaler.
; Values: default, off, dlss, fsr, xess. Takes effect at once.
upscaler = default

; Frame generation. The pictures frame generation makes to each of the title's frames.
; Values: default, off, 2x, 3x, 4x. Takes effect at once.
frame_generation = default

; Sharpening. The upscaled picture's sharpening.
; Values: default, 0 to 100. Takes effect at once.
upscaler_sharpening = default

; Crowd density. How many people walk the streets.
; Values: default, low, medium, high. Takes effect at once.
crowd_density = high
`

describe('settings.ini dos ports', () => {
  it('linha de valores: lista, intervalo e o "Takes effect" do fim', () => {
    expect(parseValues('Values: default, off, dlss, fsr, xess. Takes effect at once. LARP_UPSCALER wins over it.')).toEqual({
      values: ['off', 'dlss', 'fsr', 'xess'],
      range: null
    })
    expect(parseValues('Values: default, 0 to 100. Takes effect at once.')).toEqual({ values: [], range: { min: 0, max: 100 } })
    expect(parseValues('Values: default, 0.5, 0.75, 1. Takes effect at once.')?.values).toEqual(['0.5', '0.75', '1'])
    expect(parseValues('Upscaler. What answers the title\'s upscaler.')).toBeNull()
  })

  it('valor sem o comentário do fim, com aspas como o port lê', () => {
    expect(splitValue(' dittosr ; mine')).toEqual({ value: 'dittosr', comment: '; mine' })
    expect(splitValue(' "D:\\My #1 games" ; x')).toEqual({ value: 'D:\\My #1 games', comment: '; x' })
    expect(splitValue(' 1440p')).toEqual({ value: '1440p', comment: null })
  })

  it('opções descritas pelo próprio port, sem as da máquina nem a seção [layer]', () => {
    const o = parseGraphics(LARP)
    expect(o.map((x) => x.key)).toEqual(['resolution', 'upscaler', 'frame_generation', 'upscaler_sharpening', 'hud_scale', 'texture_distance_buildings'])
    const up = o.find((x) => x.key === 'upscaler')!
    expect(up).toMatchObject({ section: 'picture', label: 'Upscaler', about: "What answers the title's upscaler.", values: ['off', 'dlss', 'fsr', 'dittosr'], value: 'dittosr' })
    expect(o.find((x) => x.key === 'upscaler_sharpening')).toMatchObject({ range: { min: 0, max: 100 }, value: '40' })
    expect(o.find((x) => x.key === 'texture_distance_buildings')!.section).toBe('untested')
    expect(machineKey('stream_budget')).toBe(true)
    expect(machineKey('pipeline_cache_dir')).toBe(true)
    expect(machineKey('upscaler')).toBe(false)
  })

  it('a última linha da chave vale; chave sem descrição fica de fora', () => {
    const o = parseGraphics(`${LARP}\n[picture]\nupscaler = fsr\nnew_thing = on\n`)
    expect(o.find((x) => x.key === 'upscaler')!.value).toBe('fsr')
    expect(o.some((x) => x.key === 'new_thing')).toBe(false)
  })

  it('valor aceito: da lista (sem diferenciar maiúsculas), do intervalo, default; caminho nunca', () => {
    const o = parseGraphics(LARP)
    const up = o.find((x) => x.key === 'upscaler')!
    const sharp = o.find((x) => x.key === 'upscaler_sharpening')!
    expect(accepted(up, 'DLSS')).toBe('dlss')
    expect(accepted(up, 'xess')).toBeNull()
    expect(accepted(up, 'default')).toBe('default')
    expect(accepted(sharp, '100')).toBe('100')
    expect(accepted(sharp, '101')).toBeNull()
    expect(accepted(up, 'C:\\x')).toBeNull()
  })

  it('Larp → VODKA: só o que o VODKA tem, com valores que ele aceita; o resto sai com o motivo', () => {
    const profile = snapshot(parseGraphics(LARP))
    expect(profile).toEqual({
      resolution: '1440p',
      upscaler: 'dittosr',
      frame_generation: '3x',
      upscaler_sharpening: '40',
      hud_scale: '75',
      texture_distance_buildings: '0.75'
    })
    const p = plan(profile, parseGraphics(VODKA))
    expect(p.set).toEqual({ resolution: '1440p', frame_generation: '3x', upscaler_sharpening: '40' })
    expect(p.applied).toEqual(['resolution', 'frame_generation', 'upscaler_sharpening'])
    expect(p.skipped).toEqual([
      { key: 'upscaler', value: 'dittosr', reason: 'value', label: 'Upscaler' },
      { key: 'hud_scale', value: '75', reason: 'missing' },
      { key: 'texture_distance_buildings', value: '0.75', reason: 'missing' }
    ])
    // 6x não existe no VODKA
    expect(plan({ frame_generation: '6x' }, parseGraphics(VODKA)).skipped[0].reason).toBe('value')
    // o que já está igual não entra nas mudanças, mas conta como aplicado
    expect(plan({ crowd_density: 'high' }, parseGraphics(VODKA))).toEqual({ set: {}, applied: ['crowd_density'], skipped: [] })
    // chave da máquina num perfil feito à mão: ignorada em silêncio
    expect(plan({ stream_budget: '4000' }, parseGraphics(LARP))).toEqual({ set: {}, applied: [], skipped: [] })
  })

  it('grava como o menu do port: só a linha da chave, mantendo o comentário, os outros comentários e o CRLF', () => {
    const crlf = LARP.replace(/\n/g, '\r\n')
    const out = setGraphicsText(crlf, { upscaler: 'dlss', resolution: 'default' })
    expect(out).toContain('upscaler = dlss ; mine\r\n')
    expect(out).toContain('resolution = default\r\n')
    expect(out.replace('upscaler = dlss ; mine', 'upscaler = dittosr ; mine').replace('resolution = default', 'resolution = 1440p')).toBe(crlf)
    // valor com ; vai entre aspas para ser lido de volta igual
    expect(setGraphicsText('[picture]\na = x\n', { a: 'b;c' })).toBe('[picture]\na = "b;c"\n')
    // com a chave repetida, troca a última (a que o port lê)
    expect(setGraphicsText('[picture]\na = 1\na = 2\n', { a: '3' })).toBe('[picture]\na = 1\na = 3\n')
    expect(() => setGraphicsText('[picture]\n', { a: '1' })).toThrow()
  })

  it('lê e grava o arquivo; sem arquivo, null', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'graficos-'))
    const file = join(dir, 'settings.ini')
    expect(await readGraphics(file)).toBeNull()
    writeFileSync(file, `\uFEFF${VODKA}`)
    const g = (await readGraphics(file))!
    expect(g.options).toHaveLength(5)
    const p = plan(snapshot(parseGraphics(LARP)), g.options)
    await writeGraphics(file, g.text, p.set)
    const after = readFileSync(file, 'utf8')
    expect(after.startsWith('\uFEFF')).toBe(true)
    expect(parseGraphics(after).find((x) => x.key === 'frame_generation')!.value).toBe('3x')
    expect(parseGraphics(after).find((x) => x.key === 'upscaler')!.value).toBe('default')
  })

  it('Clancy: arquivo só com "chave = valor" é descrito pelo catálogo; o que nenhum dos dois descreve fica de fora', () => {
    // como o Clancy Launcher grava (sem seção e sem comentário)
    const CLANCY = [
      'language = default',
      'resolution = 2560x1440',
      'upscaler = dlss',
      'upscaler_mode = quality',
      'frame_generation = off',
      'first_person = off',
      'darner_mouse = on',
      'texture_upgrades_a_frame = 20',
      'bvh_quality = default',
      'vsync = off',
      'pipeline_cache_dir = default',
      ''
    ].join('\r\n')
    expect(parseGraphics(CLANCY)).toEqual([])
    const opts = parseGraphics(CLANCY, CLANCY_CATALOG)
    const keys = opts.map((o) => o.key)
    expect(keys).toContain('upscaler')
    expect(keys).not.toContain('darner_mouse') // é do menu F10, não do catálogo
    expect(keys).not.toContain('pipeline_cache_dir') // da máquina
    const up = opts.find((o) => o.key === 'upscaler')!
    expect(up).toMatchObject({ section: 'picture', label: 'Upscaler', value: 'dlss' })
    expect(up.values).toEqual(expect.arrayContaining(['off', 'dlss', 'fsr', 'dittosr']))
    expect(opts.find((o) => o.key === 'bvh_quality')).toMatchObject({ section: 'untested', value: 'default' })
    expect(opts.find((o) => o.key === 'vsync')!.values).toEqual(['off', 'on'])
    // o perfil de outro port: XeSS o Clancy não tem
    const p = plan({ upscaler: 'xess', vsync: 'on', hud_scale: '75' }, opts)
    expect(p.set).toEqual({ vsync: 'on' })
    expect(p.skipped.map((x) => [x.key, x.reason])).toEqual([
      ['upscaler', 'value'],
      ['hud_scale', 'missing']
    ])
    expect(setGraphicsText(CLANCY, p.set)).toBe(CLANCY.replace('vsync = off', 'vsync = on'))
  })

  it('a descrição do próprio arquivo vale mais que a do catálogo', () => {
    const text = ['[picture]', '; Upscaler. Mine.', '; Values: default, off, xess. Takes effect now.', 'upscaler = xess', ''].join('\n')
    const [o] = parseGraphics(text, CLANCY_CATALOG)
    expect(o).toMatchObject({ about: 'Mine.', values: ['off', 'xess'] })
  })

  it('opção do launcher do port: o perfil a troca (lá); travada fica de fora; sem uso não vai para o perfil', () => {
    const base = { section: 'picture' as const, about: '', range: null, launcher: true }
    const opts = [
      { ...base, key: 'frame_generator', label: 'Frame generator', values: ['dlss', 'fsr', 'xess'], value: 'xess' },
      { ...base, key: 'upscaler_mode', label: 'Upscaler mode', values: ['quality'], value: '' },
      { ...base, key: 'tree_quality', label: 'Trees', values: [], value: 'ultra' },
      { key: 'vsync', section: 'picture' as const, label: 'V-Sync', about: '', range: null, values: ['off', 'on'], value: 'off' }
    ]
    expect(snapshot(opts)).toEqual({ frame_generator: 'xess', tree_quality: 'ultra', vsync: 'off' })
    const p = plan({ frame_generator: 'dlss', tree_quality: 'low', vsync: 'on' }, opts)
    expect(p.set).toEqual({ frame_generator: 'dlss', vsync: 'on' })
    expect(p.skipped).toEqual([{ key: 'tree_quality', value: 'low', reason: 'launcher', label: 'Trees' }])
  })

  it('VODKA: o arquivo só tem o que saiu do padrão; as outras opções vêm do catálogo, no padrão', () => {
    const text = '[picture]\r\nframe_generation = 2x\r\nframe_generator = xess\r\nupscaler = dlss\r\nreflex = boost\r\n\r\n[untested]\r\ndesired_fps = 60\r\n'
    const o = parseGraphics(text, VODKA_CATALOG, true)
    expect(o.length).toBe(VODKA_CATALOG.filter((d) => !machineKey(d.key)).length)
    const by = new Map(o.map((x) => [x.key, x]))
    expect(by.get('frame_generator')?.value).toBe('xess')
    expect(by.get('reflex')).toMatchObject({ label: 'NVIDIA Reflex', value: 'boost', section: 'picture' })
    expect(by.get('hdr')?.value).toBe('default') // fora do arquivo
    expect(by.has('resolution')).toBe(false) // a resolução o launcher do VODKA dá ao abrir
    expect(by.has('stream_budget')).toBe(false)
    // trocar uma que não está no arquivo: entra no fim da seção dela, como o launcher do VODKA faz
    const sec = (k: string): string | undefined => by.get(k)?.section
    const unt = VODKA_CATALOG.find((d) => d.section === 'untested' && d.key !== 'desired_fps')!
    const out = setGraphicsText(text, { hdr: 'on', [unt.key]: unt.values[0], reflex: 'default', vsync_x: 'default' }, (k) => sec(k) ?? (k === 'vsync_x' ? 'picture' : undefined))
    expect(out).toBe(
      '[picture]\r\nframe_generation = 2x\r\nframe_generator = xess\r\nupscaler = dlss\r\nreflex = default\r\nhdr = on\r\n\r\n[untested]\r\ndesired_fps = 60\r\n' +
        `${unt.key} = ${unt.values[0]}\r\n`
    )
    // sem a seção no arquivo: cria no fim
    expect(setGraphicsText('[picture]\nhdr = on\n', { desired_fps: '30' }, () => 'untested')).toBe('[picture]\nhdr = on\n\n[untested]\ndesired_fps = 30\n')
    expect(setGraphicsText('', { hdr: 'on' }, () => 'picture')).toBe('[picture]\nhdr = on\n')
  })
})
