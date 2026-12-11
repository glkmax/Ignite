/** Textos: área "app". `ptBR` precisa ter as mesmas chaves e parâmetros que `en`. */
export const en = {
  bytesOf: (done: string, total: string) => `${done} of ${total}`,
  unconfigured: "This launcher doesn't have a game link set up yet.",
  sizeApprox: (size: string, exact: boolean) => `${exact ? '' : 'about '}${size}`,
  readyToInstallSize: (size: string) => `Ready to install: ${size} for the game alone; ports and shader cache take extra space.`,
  readyToInstall: 'Ready to install. You pick the location and folder name before the download.',
  resolving: 'Finding peers sharing the game and reading the file list.',
  downloadedOf: (done: string) => `${done} downloaded.`,
  downloading: 'Downloading.',
  pausedAt: (done: string) => `Paused at ${done}. Resumes where it left off.`,
  paused: 'Paused. Resumes where it left off.',
  finishing: 'Finishing installation.',
  installing: (name: string, tag: string | null) => `${name}: installing ${tag ?? ''}`.trim() + '.',
  removing: (name: string) => `${name}: removing.`,
  updateAvailable: (name: string, tag: string | null) => `New ${name} version: ${tag}. Update whenever you like.`,
  readyToPlay: (name: string, tag: string) => `Ready to play with ${name} ${tag}.`,
  installToPlay: (name: string, site: string) => `Install ${name} to play. Versions come from ${site} releases.`,
  usingGameIn: (dir: string) => `Using the game in ${dir}`,
  installedIn: (dir: string) => `Installed in ${dir}`,
  downloadStopped: 'The download stopped.'
}

export const ptBR: typeof en = {
  bytesOf: (done: string, total: string) => `${done} de ${total}`,
  unconfigured: 'O link do jogo ainda não foi configurado neste launcher.',
  sizeApprox: (size: string, exact: boolean) => `${exact ? '' : 'cerca de '}${size}`,
  readyToInstallSize: (size: string) => `Pronto para instalar: ${size} só do jogo; ports e cache de shaders ocupam espaço à parte.`,
  readyToInstall: 'Pronto para instalar. Você escolhe o local e o nome da pasta antes do download.',
  resolving: 'Encontrando quem compartilha o jogo e lendo a lista de arquivos.',
  downloadedOf: (done: string) => `${done} baixados.`,
  downloading: 'Baixando.',
  pausedAt: (done: string) => `Pausado em ${done}. Continua de onde parou.`,
  paused: 'Pausado. Continua de onde parou.',
  finishing: 'Finalizando a instalação.',
  installing: (name: string, tag: string | null) => `${name}: instalando ${tag ?? ''}`.trim() + '.',
  removing: (name: string) => `${name}: removendo.`,
  updateAvailable: (name: string, tag: string | null) => `Nova versão de ${name}: ${tag}. Atualize quando quiser.`,
  readyToPlay: (name: string, tag: string) => `Pronto para jogar com ${name} ${tag}.`,
  installToPlay: (name: string, site: string) =>
    `Instale ${name} para jogar. As versões vêm das releases ${site === 'GitHub' ? 'do GitHub' : `de ${site}`}.`,
  usingGameIn: (dir: string) => `Usando o jogo em ${dir}`,
  installedIn: (dir: string) => `Instalado em ${dir}`,
  downloadStopped: 'O download parou.'
}
