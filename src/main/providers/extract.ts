/**
 * Extrai o arquivo da release com o tar.exe que vem no Windows 10+ (libarchive: lê .zip, .7z, .tar.gz).
 * O tar recusa caminhos absolutos e "..", então um arquivo malicioso não escreve fora da pasta.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, cp, mkdir, readdir, rm } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { t } from '../../shared/i18n'

function tarPath(): string {
  return join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
}

function runTar(archive: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let err = ''
    const child = spawn(tarPath(), ['-xf', archive, '-C', dest], { windowsHide: true })
    child.stderr.on('data', (d: Buffer) => (err += d.toString()))
    child.once('error', (e) => reject(new Error(t().portsConfig.extract.cannotStart(e.message))))
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(t().portsConfig.extract.failed(err.trim().split('\n').pop() ?? '', code)))
    )
  })
}

/**
 * Extrai em `staging` e copia por cima de `target`. Arquivos que o jogador criou no target ficam
 * (configurações, saves). Se o arquivo tem uma única pasta na raiz (comum no GitHub), entra nela.
 */
/**
 * `preserve`: caminhos relativos ao target (arquivo ou pasta). Se já existem no target, a cópia não
 * encosta neles (nem entra na pasta); se não existem (primeira instalação), vêm do arquivo normalmente.
 */
export function makePreserveFilter(target: string, preserve: string[]): (src: string, dest: string) => boolean {
  const keep = preserve.map((p) => p.replaceAll('\\', '/').toLowerCase())
  return (_src, dest) => {
    const rel = relative(target, dest).replaceAll('\\', '/').toLowerCase()
    if (!rel || rel.startsWith('..')) return true
    const k = keep.find((x) => rel === x || rel.startsWith(x + '/'))
    return !(k && existsSync(join(target, k)))
  }
}

/** Arquivos (não pastas) dentro de `root`, relativos e com "/". */
export async function listFiles(root: string, base = root): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(root, { withFileTypes: true })) {
    const p = join(root, e.name)
    if (e.isDirectory()) out.push(...(await listFiles(p, base)))
    else out.push(relative(base, p).replaceAll('\\', '/'))
  }
  return out
}

/**
 * Extrai `archive` numa pasta `staging` vazia e devolve a raiz do conteúdo: se o arquivo tem uma única
 * pasta na raiz (comum no GitHub), a raiz é ela.
 */
export async function extractArchive(archive: string, staging: string): Promise<string> {
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  await runTar(archive, staging)
  const entries = await readdir(staging, { withFileTypes: true })
  return entries.length === 1 && entries[0].isDirectory() ? join(staging, entries[0].name) : staging
}

/** Formatos que o tar.exe abre. Outro arquivo (ex.: um MiniXS.exe solto na release) é o próprio port. */
export function isArchiveName(name: string): boolean {
  return /\.(zip|7z|rar|tar|tgz|txz|tbz2?|gz|xz|bz2|zst)$/i.test(name)
}

/**
 * Devolve os arquivos que o pacote trouxe (relativos ao target), para saber o que é do port e o que é do jogador.
 * `assetName`: nome do arquivo na release. Se não é compactado, vai para o target com esse nome, como está.
 */
export async function extractInto(
  archive: string,
  staging: string,
  target: string,
  preserve: string[] = [],
  assetName = basename(archive)
): Promise<string[]> {
  try {
    let root: string
    if (isArchiveName(assetName)) root = await extractArchive(archive, staging)
    else {
      await rm(staging, { recursive: true, force: true })
      await mkdir(staging, { recursive: true })
      await copyFile(archive, join(staging, basename(assetName)))
      root = staging
    }
    const files = await listFiles(root)
    await mkdir(target, { recursive: true })
    await cp(root, target, { recursive: true, force: true, filter: preserve.length ? makePreserveFilter(target, preserve) : undefined })
    return files
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
