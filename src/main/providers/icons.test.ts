import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ProviderConfig } from './config'
import { iconUrl, imageType, PortIcons } from './icons'

const port = (path: string, icon: string | null = null, kind: 'github' | 'gitea' = 'github'): ProviderConfig =>
  ({ id: path.replace('/', '-').toLowerCase(), icon, source: kind === 'github' ? { kind, path } : { kind, path, origin: 'https://git.x' } }) as unknown as ProviderConfig

describe('ícone do port', () => {
  it('do arquivo do repo (icon) ou o avatar do dono; fora do GitHub sem icon: nenhum', () => {
    expect(iconUrl(port('skuza-oss/vodka', 'launcher/src-tauri/icons/icon.ico'))).toBe('https://raw.githubusercontent.com/skuza-oss/vodka/HEAD/launcher/src-tauri/icons/icon.ico')
    expect(iconUrl(port('ka1qux/clancy-larp'))).toBe('https://github.com/ka1qux.png?size=96')
    expect(iconUrl(port('larp/x', null, 'gitea'))).toBeNull()
  })
  it('tipo pelo cabeçalho; octet-stream vale pela extensão; svg e html não', () => {
    expect(imageType('image/png', 'https://a/b')).toBe('image/png')
    expect(imageType('application/octet-stream', 'https://a/icon.ico')).toBe('image/x-icon')
    expect(imageType('image/vnd.microsoft.icon; charset=x', 'https://a/i')).toBe('image/x-icon')
    expect(imageType('image/svg+xml', 'https://a/i.svg')).toBeNull()
    expect(imageType('text/html', 'https://a/i.png')).toBeNull()
  })
  it('baixa uma vez por url, guarda em disco e serve dali; com erro fica sem', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'icons-'))
    let calls = 0
    let changes = 0
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    const fetchIcon = async (url: string): Promise<{ type: string | null; bytes: Buffer }> => {
      calls++
      if (url.includes('MiniXS') || url.includes('Androtim')) throw new Error('404')
      return { type: 'image/png', bytes: png }
    }
    let now = 1000
    const icons = new PortIcons(dir, fetchIcon, () => changes++, () => now)
    const a = port('larpcity/larp')
    const b = { ...port('larpcity/larp'), id: 'larp-amd' } as ProviderConfig // mesmo dono: uma imagem só
    const m = port('Androtim/MiniXS')
    expect(icons.key(a)).toBeNull()
    await icons.refresh([a, b, m])
    expect(calls).toBe(2)
    expect(changes).toBe(1)
    expect(icons.dataUrl(a)).toBe(`data:image/png;base64,${png.toString('base64')}`)
    expect(icons.key(a)).toBe(icons.key(b))
    expect(icons.dataUrl(m)).toBeNull()
    // outro início do app: lê do disco, sem baixar enquanto vale
    const again = new PortIcons(dir, fetchIcon, () => undefined, () => now)
    expect(again.dataUrl(a)).not.toBeNull()
    await again.refresh([a])
    expect(calls).toBe(2)
    // depois de 7 dias confere de novo
    now += 8 * 24 * 60 * 60 * 1000
    await again.refresh([a])
    expect(calls).toBe(3)
    expect(existsSync(dir)).toBe(true)
  })
})
