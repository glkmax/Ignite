/**
 * OptiScaler (github.com/optiscaler/OptiScaler) num port: o pacote da release oficial vai para a pasta do
 * executável do port, com o OptiScaler.dll renomeado para dxgi.dll (o vodka.exe e o clancy.exe importam o
 * dxgi.dll, então o proxy carrega assim que o port abre). Nada daqui usa o Electron: os testes rodam direto.
 *
 * O que foi posto fica num manifesto (fora da pasta do port): atualizar troca só esses arquivos e remover
 * apaga só eles. O OptiScaler.ini que já existe fica: é onde o jogador guardou as escolhas dele.
 */
import { existsSync, readFileSync } from 'node:fs'
import { copyFile, mkdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'

export const OPTISCALER_REPO = 'optiscaler/OptiScaler'
/** o pacote da release (Optiscaler_0.9.5-final.20261116.7z) */
export const OPTISCALER_ASSET = 'Optiscaler_*.7z'
/** nome com que o OptiScaler.dll fica ao lado do executável do port */
export const OPTISCALER_PROXY = 'dxgi.dll'
export const OPTISCALER_INI = 'OptiScaler.ini'
const OPTISCALER_DLL = 'optiscaler.dll'
/** o OptiScaler grava o log ao lado dele */
const OPTISCALER_LOG = 'OptiScaler.log'
/** as licenças do pacote ficam numa pasta própria (a pasta "licenses" do port é dele) */
const LICENSES_DIR = 'OptiScaler-licenses'

export interface OptiManifest {
  tag: string
  publishedAt: string
  /** arquivos postos, relativos à pasta do executável, com "/" */
  files: string[]
}

export interface OptiFile {
  /** relativo à raiz do pacote extraído */
  src: string
  /** relativo à pasta do executável do port */
  dest: string
}

/** Para onde vai um arquivo do pacote (relativo, com "/"); null = fica de fora (os scripts de instalação, o leia-me). */
export function optiDest(rel: string): string | null {
  const parts = rel.split('/')
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return null
  const name = parts[parts.length - 1]
  if (parts.length === 1) {
    if (/^setup_(windows\.bat|linux\.sh)$/i.test(name)) return null
    // "!! README_EXTRACT ALL FILES TO GAME FOLDER !!.txt": o launcher já pôs no lugar
    if (/readme/i.test(name) && /\.txt$/i.test(name)) return null
    if (name.toLowerCase() === OPTISCALER_DLL) return OPTISCALER_PROXY
    return name
  }
  if (parts[0].toLowerCase() === 'licenses') return [LICENSES_DIR, ...parts.slice(1)].join('/')
  return rel
}

/** O que copiar do pacote extraído. null = não é o pacote do OptiScaler (sem o OptiScaler.dll na raiz). */
export function planOpti(files: string[]): OptiFile[] | null {
  if (!files.some((f) => f.toLowerCase() === OPTISCALER_DLL)) return null
  return files.flatMap((src) => {
    const dest = optiDest(src)
    return dest ? [{ src, dest }] : []
  })
}

/**
 * Arquivos do port que o OptiScaler sobrescreveria. Não contam: os que uma instalação anterior pelo launcher
 * pôs (`owned`), o OptiScaler.ini (fica o que já existe) e, com uma instalação feita à mão (`manual`), os que
 * o próprio pacote traz: estão ali porque alguém já copiou o OptiScaler.
 */
export function optiConflicts(plan: OptiFile[], exists: (dest: string) => boolean, owned: string[], manual: boolean): string[] {
  if (manual) return []
  const mine = new Set(owned.map((f) => f.toLowerCase()))
  return plan.filter((f) => f.dest.toLowerCase() !== OPTISCALER_INI.toLowerCase() && !mine.has(f.dest.toLowerCase()) && exists(f.dest)).map((f) => f.dest)
}

function isInside(child: string, parent: string): boolean {
  return resolve(child).toLowerCase().startsWith(resolve(parent).toLowerCase() + sep)
}

/**
 * Copia o pacote para `target` e apaga o que a versão anterior pôs e esta não traz. Devolve os arquivos
 * desta versão (para o manifesto).
 */
export async function applyOpti(root: string, target: string, plan: OptiFile[], previous: string[]): Promise<string[]> {
  for (const f of plan) {
    const dest = join(target, f.dest)
    if (!isInside(dest, target)) continue
    if (f.dest.toLowerCase() === OPTISCALER_INI.toLowerCase() && existsSync(dest)) continue
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(root, f.src), dest)
  }
  const now = new Set(plan.map((f) => f.dest.toLowerCase()))
  await removeFiles(target, previous.filter((f) => !now.has(f.toLowerCase())))
  return plan.map((f) => f.dest)
}

/** Apaga o que o manifesto lista (e o log do OptiScaler), e as pastas que ficaram vazias. */
export async function removeOpti(target: string, files: string[]): Promise<void> {
  await removeFiles(target, [...files, OPTISCALER_LOG])
}

async function removeFiles(target: string, files: string[]): Promise<void> {
  const dirs = new Set<string>()
  for (const f of files) {
    const abs = join(target, f)
    if (!isInside(abs, target)) continue
    await rm(abs, { force: true })
    for (let d = dirname(abs); isInside(d, target); d = dirname(d)) dirs.add(d)
  }
  // mais fundas primeiro; rmdir só apaga pasta vazia (a que tem arquivo do port fica)
  for (const d of [...dirs].sort((a, b) => b.length - a.length)) await rmdir(d).catch(() => undefined)
}

export function readOptiManifest(file: string): OptiManifest | null {
  try {
    const m = JSON.parse(readFileSync(file, 'utf8')) as Partial<OptiManifest>
    if (typeof m.tag !== 'string' || typeof m.publishedAt !== 'string' || !Array.isArray(m.files)) return null
    return { tag: m.tag, publishedAt: m.publishedAt, files: m.files.filter((x): x is string => typeof x === 'string') }
  } catch {
    return null
  }
}

export async function writeOptiManifest(file: string, m: OptiManifest): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(m, null, 2))
}
