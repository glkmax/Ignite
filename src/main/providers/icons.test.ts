import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ProviderConfig, RepoSource } from './config'
import { iconCandidates, iconUrl, imageType, PortIcons } from './icons'

const gh = (path: string): RepoSource => ({ kind: 'github', origin: 'https://github.com', path, web: `https://github.com/${path}` })
const gitea = (origin: string, path: string): RepoSource => ({ kind: 'gitea', origin, path, web: `${origin}/${path}` })
const port = (sources: RepoSource[], icon: string | null = null, id = sources[0].path.replace('/', '-').toLowerCase()): ProviderConfig =>
  ({ id, icon, source: sources[0], sources: sources.map((source) => ({ key: source.path, source })) }) as unknown as ProviderConfig

describe('ícone do port', () => {
  it('do arquivo do repo (icon) ou o avatar do dono, no GitHub e no Gitea', () => {
    expect(iconUrl(port([gh('skuza-oss/vodka')], 'launcher/src-tauri/icons/icon.ico'))).toBe('https://raw.githubusercontent.com/skuza-oss/vodka/HEAD/launcher/src-tauri/icons/icon.ico')
    expect(iconUrl(port([gh('ka1qux/clancy-larp')]))).toBe('https://github.com/ka1qux.png?size=96')
    // Gitea/Forgejo: avatar pela rota que redireciona para a imagem; o arquivo pela API raw (ramo padrão)
    expect(iconUrl(port([gitea('https://git.gtahub.st', 'ByBogdy/victory-bogdy')]))).toBe('https://git.gtahub.st/user/avatar/ByBogdy/96')
    expect(iconUrl(port([gitea('https://git.x', 'a/b')], 'docs/my icon.png'))).toBe('https://git.x/api/v1/repos/a/b/raw/docs/my%20icon.png')
  })

  it('uma opção por fonte, na ordem: a principal e depois as reservas, sem repetir', () => {
    const larp = port([gh('larpcity/larp'), gitea('https://git.larpcity.xyz', 'larpcity/larp'), gitea('https://git.gtahub.st', 'gamingwithhomie69/larpcity')])
    expect(iconCandidates(larp).map((c) => c.url)).toEqual([
      'https://github.com/larpcity.png?size=96',
      'https://git.larpcity.xyz/user/avatar/larpcity/96',
      'https://git.gtahub.st/user/avatar/gamingwithhomie69/96'
    ])
    expect(iconCandidates(larp)[1].source.origin).toBe('https://git.larpcity.xyz')
    expect(iconCandidates(port([gh('a/x'), gh('a/y')])).map((c) => c.url)).toEqual(['https://github.com/a.png?size=96'])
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
    const a = port([gh('larpcity/larp')])
    const b = port([gh('larpcity/larp')], null, 'larp-amd') // mesmo dono: uma imagem só
    const m = port([gh('Androtim/MiniXS')])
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

  it('sem imagem na principal, usa a de uma reserva; e passa a fonte para o download conferir o servidor', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'icons-'))
    const asked: string[] = []
    const origins: string[] = []
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
    const fetchIcon = async (url: string, source: RepoSource): Promise<{ type: string | null; bytes: Buffer }> => {
      asked.push(url)
      origins.push(source.origin)
      if (url.startsWith('https://github.com/')) throw new Error('404')
      if (url.includes('git.um')) return { type: 'text/html', bytes: Buffer.from('<html>') } // página, não imagem
      return { type: 'image/png', bytes: png }
    }
    let now = 1000
    const icons = new PortIcons(dir, fetchIcon, () => undefined, () => now)
    const p = port([gh('dono/port'), gitea('https://git.um', 'dono/port'), gitea('https://git.dois', 'dono/port')])
    await icons.refresh([p])
    expect(asked).toEqual(['https://github.com/dono.png?size=96', 'https://git.um/user/avatar/dono/96', 'https://git.dois/user/avatar/dono/96'])
    expect(origins).toEqual(['https://github.com', 'https://git.um', 'https://git.dois'])
    expect(icons.dataUrl(p)).toBe(`data:image/png;base64,${png.toString('base64')}`)
    // as que falharam não são pedidas de novo a cada consulta
    await icons.refresh([p])
    expect(asked).toHaveLength(3)
    // passado o prazo, tenta a principal de novo; se ela voltar, vale a dela
    now += 8 * 24 * 60 * 60 * 1000
    const ok = async (url: string): Promise<{ type: string | null; bytes: Buffer }> => {
      asked.push(url)
      return { type: 'image/jpeg', bytes: png }
    }
    const later = new PortIcons(dir, ok, () => undefined, () => now)
    await later.refresh([p])
    expect(asked[3]).toBe('https://github.com/dono.png?size=96')
    expect(later.dataUrl(p)).toMatch(/^data:image\/jpeg;base64,/)
  })
})
