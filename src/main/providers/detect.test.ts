/** Port detection against the project's own providers.json: every provider must be found. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseProvidersConfig } from './config'
import { detectPorts } from './detect'

const configs = parseProvidersConfig(readFileSync(join(process.cwd(), 'resources', 'providers', 'providers.json'), 'utf8'))
let root: string

function put(...parts: string[]): void {
  const file = join(root, ...parts)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, 'MZ')
}

/** Creates what the port's play buttons run. */
function fakePort(id: string, folder: string): void {
  for (const a of configs.find((c) => c.id === id)!.play) if (a.run) put(folder, a.run.replace(/^\{port\}[\\/]/, ''))
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'detect-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('detectPorts', () => {
  it('finds every provider in its own folder, all at once', () => {
    for (const c of configs) fakePort(c.id, c.id)
    expect(detectPorts(root, configs, null)).toEqual(Object.fromEntries(configs.map((c) => [c.id, c.id])))
  })

  it.each(configs.map((c) => c.id))('%s: found in a folder with any name, on its GPU', (id) => {
    fakePort(id, 'my port')
    const gpu = configs.find((c) => c.id === id)!.gpu ?? 'nvidia'
    expect(detectPorts(root, configs, gpu)).toEqual({ [id]: 'my port' })
  })

  it('finds a package extracted with an extra folder level', () => {
    fakePort('clancy', 'clancy/Clancy-1.7.0')
    fakePort('vodka', 'stuff/vodka-win64')
    expect(detectPorts(root, configs, null)).toEqual({ clancy: 'clancy/Clancy-1.7.0', vodka: 'stuff/vodka-win64' })
  })

  it('takes the newest of two copies', () => {
    fakePort('clancy', 'Clancy-1.6.2')
    fakePort('clancy', 'Clancy-1.10.0')
    expect(detectPorts(root, configs, null)).toEqual({ clancy: 'Clancy-1.10.0' })
  })

  it('tells the Larp variants apart by package name, and leaves out a tie', () => {
    fakePort('larp-amd', 'larp-1.2-windows-amd-FULL')
    expect(detectPorts(root, configs, 'nvidia')).toEqual({ 'larp-amd': 'larp-1.2-windows-amd-FULL' })
    rmSync(join(root, 'larp-1.2-windows-amd-FULL'), { recursive: true })
    fakePort('larp-amd', 'larp')
    expect(detectPorts(root, configs, null)).toEqual({})
  })

  it('does not take the inner LarpNeo folder for a plain Larp', () => {
    fakePort('larp-neo-nvidia', '.')
    expect(detectPorts(root, configs, 'nvidia')).toEqual({})
  })

  it('accepts an id folder whose executable has another name, but not one without executables', () => {
    put('clancy', 'old-clancy.exe')
    put('vodka', 'data', 'save.bin')
    put('.tmp', 'vodka-launcher.exe')
    put('photos', 'setup.exe')
    expect(detectPorts(root, configs, null)).toEqual({ clancy: 'clancy' })
  })

  it('survives a missing folder', () => {
    expect(detectPorts(join(root, 'nope'), configs, null)).toEqual({})
  })
})
