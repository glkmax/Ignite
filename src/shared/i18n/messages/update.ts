/** Textos: atualização do próprio launcher. `ptBR` precisa ter as mesmas chaves e parâmetros que `en`. */
export const en = {
  section: 'Ignite updates',
  version: (v: string) => `Version ${v}`,
  devBuild: 'Updates only run in the portable build.',
  upToDate: 'You have the latest version.',
  checking: 'Checking for a new version…',
  downloading: (v: string, pct: string | null) => `Downloading Ignite ${v}${pct ? ` (${pct})` : ''}…`,
  autoUpdating: (v: string, pct: string | null) => `Updating Ignite to ${v}${pct ? ` (${pct})` : ''}… It restarts on its own when done.`,
  ready: (v: string) => `Ignite ${v} is ready. It installs when you restart.`,
  updated: (from: string, to: string) => `Updated from ${from} to ${to}.`,
  checkedAgo: (when: string) => `Checked ${when}.`,
  checkNow: 'Check for updates',
  restart: 'Restart to update',
  releaseNotes: "What's new",
  // erros
  failed: (msg: string) => `Couldn't update: ${msg}`,
  folderReadOnly: (dir: string) => `Ignite can't write to its own folder (${dir}). Move it to a folder you can write to, or download the new version from GitHub.`,
  lowSpace: (needed: string, free: string) => `not enough space: needs ${needed}, ${free} free.`,
  noExe: (exe: string) => `the package doesn't contain ${exe}.`,
  checksumMismatch: 'the downloaded file is corrupted (SHA-256 doesn\'t match). It will download again next time.',
  applyFailed: (to: string, code: number) =>
    `The update to ${to} didn't finish (robocopy code ${code}): a file may have been in use. Restart to try again.`,
  busy: 'Wait for the current download or install to finish, then restart to update.'
}

export const ptBR: typeof en = {
  section: 'Atualizações do Ignite',
  version: (v: string) => `Versão ${v}`,
  devBuild: 'A atualização só funciona no portable.',
  upToDate: 'Você está na versão mais nova.',
  checking: 'Procurando versão nova…',
  downloading: (v: string, pct: string | null) => `Baixando o Ignite ${v}${pct ? ` (${pct})` : ''}…`,
  autoUpdating: (v: string, pct: string | null) => `Atualizando o Ignite para a ${v}${pct ? ` (${pct})` : ''}… Ele reinicia sozinho ao terminar.`,
  ready: (v: string) => `O Ignite ${v} está pronto. Ele é instalado quando você reiniciar.`,
  updated: (from: string, to: string) => `Atualizado da ${from} para a ${to}.`,
  checkedAgo: (when: string) => `Conferido ${when}.`,
  checkNow: 'Procurar atualização',
  restart: 'Reiniciar e atualizar',
  releaseNotes: 'Novidades',
  failed: (msg: string) => `Não deu para atualizar: ${msg}`,
  folderReadOnly: (dir: string) =>
    `O Ignite não consegue gravar na própria pasta (${dir}). Mova-o para uma pasta onde você pode gravar, ou baixe a versão nova no GitHub.`,
  lowSpace: (needed: string, free: string) => `falta espaço: precisa de ${needed}, há ${free} livres.`,
  noExe: (exe: string) => `o pacote não tem o ${exe}.`,
  checksumMismatch: 'o arquivo baixado veio corrompido (o SHA-256 não confere). Ele será baixado de novo na próxima vez.',
  applyFailed: (to: string, code: number) =>
    `A atualização para a ${to} não terminou (código ${code} do robocopy): algum arquivo podia estar em uso. Reinicie para tentar de novo.`,
  busy: 'Espere o download ou a instalação atual terminar e reinicie para atualizar.'
}
