/**
 * Executa as ações do providers.json pela extensão do arquivo:
 *   .exe (ou qualquer executável) → direto
 *   .bat / .cmd                  → cmd.exe /c
 *   .ps1                          → powershell -ExecutionPolicy Bypass -File
 */
import { spawn, type SpawnOptions } from 'node:child_process'
import { existsSync, openSync, closeSync } from 'node:fs'
import { prepareClancyStart } from './clancy'
import { electronMonitorSize } from './monitor'
import { dirname, extname, isAbsolute, join, normalize } from 'node:path'
import type { ProviderAction } from './config'
import { t } from '../../shared/i18n'

function quoteForCmd(arg: string): string {
  return `"${arg.replace(/"/g, '""')}"`
}

function command(a: ProviderAction): { file: string; args: string[]; verbatim: boolean } {
  const ext = extname(a.run).toLowerCase()
  if (ext === '.bat' || ext === '.cmd') {
    const comspec = process.env.ComSpec || join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe')
    // /s + aspas externas: o cmd preserva as aspas internas de caminhos com espaço
    const line = [a.run, ...a.args].map(quoteForCmd).join(' ')
    return { file: comspec, args: ['/d', '/s', '/c', `"${line}"`], verbatim: true }
  }
  if (ext === '.ps1') {
    return { file: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', a.run, ...a.args], verbatim: false }
  }
  return { file: a.run, args: a.args, verbatim: false }
}

/**
 * Administrador: o PowerShell abre o comando com Start-Process -Verb RunAs (janela UAC) e espera.
 * Arquivo e argumentos vão por variável de ambiente, sem passar por aspas aninhadas.
 */
function elevated(cmd: ReturnType<typeof command>, cwd: string | undefined): { cmd: ReturnType<typeof command>; env: Record<string, string> } {
  const argString = cmd.verbatim ? cmd.args.join(' ') : cmd.args.map(quoteForCmd).join(' ')
  const script =
    "$ErrorActionPreference='Stop'; $a=@{FilePath=$env:LAUNCHER_ELEV_FILE; Verb='RunAs'; Wait=$true; PassThru=$true}; " +
    "if ($env:LAUNCHER_ELEV_ARGS) { $a.ArgumentList=$env:LAUNCHER_ELEV_ARGS }; " +
    "if ($env:LAUNCHER_ELEV_CWD) { $a.WorkingDirectory=$env:LAUNCHER_ELEV_CWD }; " +
    'try { $p = Start-Process @a; exit $p.ExitCode } catch { Write-Error $_; exit 1 }'
  return {
    cmd: { file: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], verbatim: false },
    env: { LAUNCHER_ELEV_FILE: cmd.file, LAUNCHER_ELEV_ARGS: argString, LAUNCHER_ELEV_CWD: cwd ?? '' }
  }
}

/**
 * Whether Play starts the program hidden. Hiding only suits the console of a .bat/.cmd/.ps1 host (cmd.exe,
 * powershell.exe): a GUI .exe started hidden gets SW_HIDE as its first show command, so the port's own launcher
 * runs with no window at all (Larp More Better's larp-launcher.exe did).
 */
export function hidesOnPlay(a: Pick<ProviderAction, 'run' | 'console' | 'admin'>): boolean {
  if (a.console) return false
  if (a.admin) return true // the PowerShell that asks for elevation; the program itself opens visible
  const ext = extname(a.run).toLowerCase()
  return ext === '.bat' || ext === '.cmd' || ext === '.ps1'
}

function prepare(action: ProviderAction, env: Record<string, string>, label: string): { cmd: ReturnType<typeof command>; opts: SpawnOptions } {
  // barras mistas ("{port}/bin/x.ps1" depois de expandir) viram o formato do Windows
  const a = isAbsolute(action.run) ? { ...action, run: normalize(action.run) } : action
  if (isAbsolute(a.run) && !existsSync(a.run)) throw new Error(t().portsConfig.runner.fileNotFound(label, a.run))
  const cwd = a.cwd ?? (isAbsolute(a.run) ? dirname(a.run) : undefined)
  if (cwd && !existsSync(cwd)) throw new Error(t().portsConfig.runner.folderMissing(label, cwd))
  if (a.admin) {
    const e = elevated(command(a), cwd)
    return { cmd: e.cmd, opts: { cwd, env: { ...process.env, ...env, ...a.env, ...e.env }, windowsHide: true } }
  }
  return {
    cmd: command(a),
    opts: { cwd, env: { ...process.env, ...env, ...a.env }, windowsHide: !a.console }
  }
}

/** Instalação/setup: espera terminar e devolve o código de saída; a saída vai para o log. */
export function runAndWait(a: ProviderAction, env: Record<string, string>, logFile: string, label: string): Promise<number> {
  const { cmd, opts } = prepare(a, env, label)
  const fd = openSync(logFile, 'a')
  return new Promise((resolve, reject) => {
    const child = spawn(cmd.file, cmd.args, { ...opts, stdio: ['ignore', fd, fd], windowsVerbatimArguments: cmd.verbatim })
    child.once('error', (err) => {
      closeSync(fd)
      reject(new Error(`${label}: ${err.message}`))
    })
    child.once('exit', (code) => {
      closeSync(fd)
      resolve(code ?? 1)
    })
  })
}

/** Jogar: abre solto do launcher (fechar o launcher não fecha o jogo). */
export function runDetached(
  a: ProviderAction,
  env: Record<string, string>,
  label: string,
  portDir?: string
): Promise<void> {
  if (a.clancy && portDir) return runClancy(a, env, label, portDir)
  const { cmd, opts } = prepare(a, env, label)
  return new Promise((resolve, reject) => {
    const child = spawn(cmd.file, cmd.args, {
      ...opts,
      windowsHide: hidesOnPlay(a),
      detached: true,
      stdio: 'ignore',
      windowsVerbatimArguments: cmd.verbatim
    })
    child.once('error', (err) => reject(new Error(`${label}: ${err.message}`)))
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

/**
 * Jogar como o PLAY do Clancy Launcher: mesmas variáveis, mesmos arquivos do jogo, saída em
 * logs\play.log e play-out.log, sem janela. As variáveis CLANCY_* herdadas não passam: só as dele.
 */
async function runClancy(a: ProviderAction, env: Record<string, string>, label: string, portDir: string): Promise<void> {
  const start = prepareClancyStart(portDir, a.clancy === 'ini' ? null : a.clancy, electronMonitorSize)
  if (!existsSync(start.exe)) throw new Error(t().portsConfig.runner.fileNotFound(label, start.exe))
  const base = Object.fromEntries(Object.entries({ ...process.env, ...env, ...a.env }).filter(([k]) => !k.toUpperCase().startsWith('CLANCY_')))
  const out = openSync(start.logs.out, 'w')
  const err = openSync(start.logs.err, 'w')
  return new Promise((resolve, reject) => {
    const child = spawn(start.exe, start.args, {
      cwd: start.cwd,
      env: { ...base, ...start.env },
      detached: true,
      windowsHide: true,
      stdio: ['ignore', out, err]
    })
    const close = (): void => {
      closeSync(out)
      closeSync(err)
    }
    child.once('error', (e) => {
      close()
      reject(new Error(`${label}: ${e.message}`))
    })
    child.once('spawn', () => {
      close() // o filho já tem as próprias cópias dos arquivos
      child.unref()
      resolve()
    })
  })
}
