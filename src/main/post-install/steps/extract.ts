/**
 * Extração com 7-Zip (lê .rar em várias partes: abrir a parte 1 extrai as outras).
 * Procura primeiro o 7z.exe que vem com o launcher (resources/bin), depois o instalado no Windows.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { t } from '../../../shared/i18n'

export function find7z(binDir: string): string {
  const candidates = [
    join(binDir, '7z.exe'),
    join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', '7-Zip', '7z.exe')
  ]
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw new Error(t().download.sevenZipNotFound)
  return found
}

function run7z(exe: string, archive: string, dest: string, report: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    // -bsp1: porcentagem no stdout; -y: sem perguntas; -aoa: sobrescreve
    const child = spawn(exe, ['x', archive, `-o${dest}`, '-y', '-aoa', '-bsp1', '-bso0', '-bse1'], { windowsHide: true })
    let out = ''
    child.stdout.on('data', (d: Buffer) => {
      const text = d.toString()
      out = (out + text).slice(-2000)
      const m = [...text.matchAll(/(\d{1,3})%/g)].pop()
      if (m) report(Math.min(Number(m[1]), 100) / 100)
    })
    child.once('error', (e) => reject(new Error(t().download.sevenZipOpenFailed(e.message))))
    child.once('exit', (code) => {
      if (code === 0) return resolve()
      const line = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => /error|can not|cannot|wrong|missing/i.test(l)).pop()
      reject(new Error(t().download.sevenZipFailed(code, line)))
    })
  })
}

/**
 * Extrai em `staging` e copia o conteúdo para `target`. Com `flatten`, se o arquivo tem uma única
 * pasta na raiz, o conteúdo dela é que vai para o target (sem criar pasta dentro de pasta).
 */
export async function extractArchive(
  binDir: string,
  archive: string,
  target: string,
  flatten: boolean,
  report: (f: number) => void
): Promise<void> {
  if (!existsSync(archive)) throw new Error(t().download.archiveNotFound(archive))
  const staging = join(target, '_launcher_extract')
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  try {
    await run7z(find7z(binDir), archive, staging, (f) => report(f * 0.9))
    let root = staging
    if (flatten) {
      const entries = await readdir(staging, { withFileTypes: true })
      if (entries.length === 1 && entries[0].isDirectory()) root = join(staging, entries[0].name)
    }
    await cp(root, target, { recursive: true, force: true })
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
