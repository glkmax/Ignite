import { describe, expect, it } from 'vitest'
import type { Aria2Status } from './aria2-rpc'
import { mapStatus } from './status-map'

const base: Aria2Status = {
  gid: 'a',
  status: 'active',
  totalLength: '1000',
  completedLength: '250',
  downloadSpeed: '100',
  connections: '7',
  numSeeders: '3',
  seeder: 'false'
}

describe('mapStatus', () => {
  it('GID de metadados ativo = resolvendo', () => {
    expect(mapStatus(base, true)).toEqual({ kind: 'resolving' })
  })

  it('metadados concluídos seguem para o GID real', () => {
    expect(mapStatus({ ...base, status: 'complete', followedBy: ['b'] }, true)).toEqual({ kind: 'followed', nextGid: 'b' })
  })

  it('download ativo traz números', () => {
    expect(mapStatus(base, false)).toEqual({
      kind: 'downloading',
      completed: 250,
      total: 1000,
      speed: 100,
      peers: 7,
      seeders: 3
    })
  })

  it('seed conta como concluído (não semeamos)', () => {
    expect(mapStatus({ ...base, seeder: 'true' }, false)).toEqual({ kind: 'complete' })
    expect(mapStatus({ ...base, completedLength: '1000' }, false)).toEqual({ kind: 'complete' })
  })

  it('pausado mantém progresso', () => {
    expect(mapStatus({ ...base, status: 'paused' }, false)).toEqual({ kind: 'paused', completed: 250, total: 1000 })
  })

  it('erro de disco cheio é traduzido', () => {
    const r = mapStatus({ ...base, status: 'error', errorCode: '9', errorMessage: 'No space' }, false)
    expect(r).toEqual({ kind: 'error', message: 'Espaço em disco insuficiente.' })
  })

  it('erro desconhecido passa a mensagem do aria2', () => {
    const r = mapStatus({ ...base, status: 'error', errorCode: '99', errorMessage: 'boom' }, false)
    expect(r).toEqual({ kind: 'error', message: 'boom' })
  })

  it('total 0 em download normal não vira concluído', () => {
    expect(mapStatus({ ...base, totalLength: '0', completedLength: '0' }, false).kind).toBe('downloading')
  })
})
