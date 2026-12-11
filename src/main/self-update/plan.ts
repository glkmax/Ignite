/**
 * Partes do auto update que não dependem do Electron: qual release instalar e o script que troca os
 * arquivos do launcher depois que ele fecha.
 */
import { matchAsset } from '../providers/config'
import type { ReleaseAsset, ReleaseInfo } from '../providers/releases'

/** Repositório com as releases do launcher. */
export const UPDATE_REPO = 'glkmax/Ignite'

/** O zip que o electron-builder gera (win.artifactName no electron-builder.yml). */
export const UPDATE_ASSET = 'IgniteLauncher-*-win-x64.zip'

/** Executável dentro do zip (win.executableName). */
export const UPDATE_EXE = 'IgniteLauncher.exe'

type Version = { core: number[]; pre: string[] }

function parseVersion(v: string): Version | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(v.trim())
  if (!m) return null
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] }
}

/** Compara versões semver ("v1.2.3", "1.2.3-beta.1"): <0, 0 ou >0. Versão inválida vale menos que qualquer válida. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) return (x ? 1 : 0) - (y ? 1 : 0)
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i]
  // sem sufixo vale mais que com sufixo (1.0.0 > 1.0.0-beta)
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? 0 : 1) - (y.pre.length ? 0 : 1)
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1
    const pn = /^\d+$/.test(p)
    const qn = /^\d+$/.test(q)
    if (pn && qn && Number(p) !== Number(q)) return Number(p) - Number(q)
    if (pn !== qn) return pn ? -1 : 1
    if (p !== q) return p < q ? -1 : 1
  }
  return 0
}

/** A tag de uma página de release do GitHub (".../releases/tag/v1.0.3" → "v1.0.3"); null = não é uma. */
export function tagFromReleaseUrl(url: string, repo: string): string | null {
  const prefix = `https://github.com/${repo}/releases/tag/`.toLowerCase()
  if (!url.toLowerCase().startsWith(prefix)) return null
  const tag = url.slice(prefix.length)
  return tag && !/[/?#]/.test(tag) ? decodeURIComponent(tag) : null
}

/**
 * A release montada sem a API (quando o GitHub limita as consultas): os nomes dos arquivos são os que o
 * electron-builder sempre gera, e o endereço de download do GitHub não gasta o limite. Tamanho
 * desconhecido (0): vem do download.
 */
export function webRelease(repo: string, tag: string): ReleaseInfo {
  const version = tag.replace(/^v/i, '')
  const zip = UPDATE_ASSET.replace('*', version)
  const base = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}`
  return {
    tag,
    name: tag,
    publishedAt: '',
    prerelease: false,
    assets: [zip, `${zip}.sha256`].map((name) => ({ name, url: `${base}/${name}`, size: 0 })),
    notes: '',
    url: `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`
  }
}

export interface UpdatePick {
  release: ReleaseInfo
  /** versão sem o "v" */
  version: string
  asset: ReleaseAsset
}

/**
 * A versão estável mais nova que a atual e que tem o zip do launcher. Pre-release fica de fora: só
 * atualiza sozinho para versão publicada como estável.
 */
export function pickUpdate(releases: ReleaseInfo[], current: string): UpdatePick | null {
  let best: UpdatePick | null = null
  for (const release of releases) {
    if (release.prerelease) continue
    const version = release.tag.replace(/^v/i, '')
    if (!parseVersion(version) || compareVersions(version, current) <= 0) continue
    if (best && compareVersions(version, best.version) <= 0) continue
    const asset = release.assets.find((a) => matchAsset(UPDATE_ASSET, a.name))
    if (asset) best = { release, version, asset }
  }
  return best
}

/**
 * Script do PowerShell que roda depois que o launcher fecha: espera o processo sair, copia a versão
 * nova por cima da pasta do launcher (robocopy, com novas tentativas se algum arquivo ainda estiver
 * preso), grava o resultado e, se pedido, abre o launcher de novo. A pasta data\ não está no pacote,
 * então configurações, ports e saves ficam como estão. Os valores chegam em variáveis ($WaitPid…).
 */
const APPLY_BODY = `$ErrorActionPreference = 'Continue'
try { Wait-Process -Id $WaitPid -Timeout 120 -ErrorAction Stop } catch {}
Start-Sleep -Milliseconds 500
$code = 99
for ($i = 0; $i -lt 6; $i++) {
  & robocopy $Src $Dst /E /R:5 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null
  $code = $LASTEXITCODE
  if ($code -lt 8) { break }
  Start-Sleep -Seconds 2
}
$ok = $code -lt 8
$json = @{ ok = $ok; code = $code; from = $From; to = $To } | ConvertTo-Json -Compress
[IO.File]::WriteAllText($Result, $json)
if ($ok) { Remove-Item -LiteralPath $Staging -Recurse -Force -ErrorAction SilentlyContinue }
if ($Relaunch -eq 1 -and (Test-Path -LiteralPath $Exe)) { Start-Process -FilePath $Exe -WorkingDirectory $Dst }
`

export interface ApplyArgs {
  pid: number
  /** raiz do pacote extraído (onde está o exe novo) */
  src: string
  /** pasta temporária da extração (apagada depois) */
  staging: string
  /** pasta do launcher */
  dst: string
  /** exe a abrir depois */
  exe: string
  /** arquivo com o resultado, lido na próxima abertura */
  result: string
  from: string
  to: string
  relaunch: boolean
}

/** Texto literal do PowerShell (aspas simples: nada é interpretado; ' vira ''). */
const lit = (v: string): string => `'${v.replaceAll("'", "''")}'`

/** O script completo, com os valores no começo. */
export function applyScript(a: ApplyArgs): string {
  const vars = [
    `$WaitPid = ${Math.trunc(a.pid)}`,
    `$Src = ${lit(a.src)}`,
    `$Staging = ${lit(a.staging)}`,
    `$Dst = ${lit(a.dst)}`,
    `$Exe = ${lit(a.exe)}`,
    `$Result = ${lit(a.result)}`,
    `$From = ${lit(a.from)}`,
    `$To = ${lit(a.to)}`,
    `$Relaunch = ${a.relaunch ? 1 : 0}`
  ]
  return vars.join('\n') + '\n' + APPLY_BODY
}

/**
 * Argumentos do powershell.exe. O script vai em -EncodedCommand (UTF-16 em base64): caminhos com
 * espaço, aspas, & ou acento passam intactos por qualquer linha de comando (inclusive a do cmd).
 */
export function applyPowerShellArgs(a: ApplyArgs): string[] {
  const encoded = Buffer.from(applyScript(a), 'utf16le').toString('base64')
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded]
}

/** Resultado que o script deixou: lido (e apagado) na abertura seguinte. */
export interface ApplyResult {
  ok: boolean
  code: number
  from: string
  to: string
}

export function parseApplyResult(text: string): ApplyResult | null {
  try {
    const j = JSON.parse(text.replace(/^﻿/, '')) as Partial<ApplyResult>
    if (typeof j.ok !== 'boolean' || typeof j.from !== 'string' || typeof j.to !== 'string') return null
    return { ok: j.ok, code: typeof j.code === 'number' ? j.code : -1, from: j.from, to: j.to }
  } catch {
    return null
  }
}
