import { describe, expect, it } from 'vitest'
import { magnetLength } from './magnet'

describe('magnetLength', () => {
  it('lê o xl quando o magnet traz', () => {
    expect(magnetLength('magnet:?xt=urn:btih:abc&dn=Jogo&xl=223338299392&tr=udp%3A%2F%2Fx')).toBe(223338299392)
  })
  it('null quando não traz ou é inválido', () => {
    expect(magnetLength('magnet:?xt=urn:btih:abc&dn=Jogo')).toBeNull()
    expect(magnetLength('magnet:?xt=urn:btih:abc&xl=12a')).toBeNull()
    expect(magnetLength('magnet:?xl=0')).toBeNull()
    expect(magnetLength('')).toBeNull()
    expect(magnetLength('https://x/?xl=10')).toBeNull()
  })
})
