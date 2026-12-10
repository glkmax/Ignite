/** Textos: área "portsMain". `ptBR` precisa ter as mesmas chaves e parâmetros que `en`. */
export const en = {
  // botões de jogar
  playOption: (n: number) => `Option ${n}`,
  play: 'Play',

  // providers e pasta dos ports
  unknownProvider: 'Unknown provider.',
  removeInstalledFirst: 'Remove the installed providers before changing the ports folder.',
  pickNotRoot: 'Pick a folder, not the root of a drive.',
  pickOutsideGame: 'Pick a folder outside the game folder.',
  providerDirOutside: 'Provider folder is outside the ports folder.',

  // saves
  savesDirOutsidePort: (name: string) => `The saves folder for ${name} must be inside the port folder or the port's own AppData folder.`,
  noSavesDir: (name: string) => `${name} doesn't declare a saves folder in providers.json.`,
  installFirst: (name: string) => `Install ${name} first.`,
  installBeforeRestore: (name: string) => `Install ${name} before bringing in saves.`,
  nothingToBackup: (name: string) => `${name} has no saves to back up yet.`,
  waitTask: 'Wait for the current task to finish.',
  pickAnotherPort: 'Pick a different port.',
  noSavesToBring: (name: string) => `${name} has no saves to bring in.`,
  copyOf: (portName: string, tag: string | null) => `backup of ${portName}${tag ? ` ${tag}` : ''}`,
  copy: 'backup',
  savesNotFound: (folder: string, rel: string) =>
    `No saves found in ${folder}. Pick the port folder (the one containing ${rel}) or the saves folder itself.`,
  alreadySavesDir: (name: string) => `That's already the saves folder for ${name}.`,
  restoreFailed: (msg: string) => `Couldn't bring in the saves: ${msg}. Close the game and try again.`,
  invalidCopy: 'Invalid save backup.',
  copyGone: 'That backup no longer exists.',

  // notas das cópias de saves (gravadas em copia.json)
  noteManual: 'saved by you',
  noteBeforeRestore: (label: string) => `before bringing in saves from ${label}`,
  noteBeforeVersion: (up: boolean, tag: string) => `before ${up ? 'updating' : 'rolling back'} to ${tag}`,
  noteBeforeRemove: 'before removing',

  // instalar
  installGameFirst: 'Install the game before the providers.',
  versionNotFound: (tag: string) => `Version ${tag} not found.`,
  noRelease: (repo: string) => `${repo} has no published release yet.`,
  noMatchingAsset: (tag: string, pattern: string) => `Version ${tag} has no file matching "${pattern}".`,
  lowSpace: (name: string, size: string, needed: string, free: string) =>
    `Not enough space for ${name}: the file is ${size} and installing needs about ${needed} free; the ports drive has ${free}.`,
  checksumMismatch: (name: string, tag: string) =>
    `The downloaded file for ${name} ${tag} doesn't match the SHA-256 checksum published in the release. Nothing was installed; try again.`,
  setupStep: (name: string, step: number, total: number) => `Setup for ${name}${total > 1 ? ` (${step}/${total})` : ''}`,
  stepFailed: (what: string, code: number, log: string) => `${what} failed (exit code ${code}). Details in ${log}`,
  removeFailed: (msg: string) => `Couldn't remove: ${msg}`,

  // jogar
  gameNotReady: "The game isn't ready yet.",
  pickProvider: 'Pick a provider.',
  installBeforePlay: (name: string) => `Install ${name} before playing.`,
  invalidPlay: 'Invalid play option.',
  prepareOf: (name: string) => `Preparing ${name}`,
  playWith: (name: string) => `Play with ${name}`
}

export const ptBR: typeof en = {
  playOption: (n: number) => `Opção ${n}`,
  play: 'Jogar',

  unknownProvider: 'Provider desconhecido.',
  removeInstalledFirst: 'Remova os providers instalados antes de trocar a pasta dos ports.',
  pickNotRoot: 'Escolha uma pasta, não a raiz do disco.',
  pickOutsideGame: 'Escolha uma pasta fora da pasta do jogo.',
  providerDirOutside: 'Pasta do provider fora da pasta dos ports.',

  savesDirOutsidePort: (name: string) => `A pasta de saves de ${name} precisa ficar dentro da pasta do port ou na pasta do port no AppData.`,
  noSavesDir: (name: string) => `${name} não declara a pasta de saves no providers.json.`,
  installFirst: (name: string) => `Instale ${name} antes.`,
  installBeforeRestore: (name: string) => `Instale ${name} antes de trazer saves.`,
  nothingToBackup: (name: string) => `${name} ainda não tem saves para guardar.`,
  waitTask: 'Espere a tarefa atual terminar.',
  pickAnotherPort: 'Escolha outro port.',
  noSavesToBring: (name: string) => `${name} não tem saves para trazer.`,
  copyOf: (portName: string, tag: string | null) => `cópia de ${portName}${tag ? ` ${tag}` : ''}`,
  copy: 'cópia',
  savesNotFound: (folder: string, rel: string) =>
    `Não achei saves em ${folder}. Escolha a pasta do port (a que tem ${rel}) ou a própria pasta de saves.`,
  alreadySavesDir: (name: string) => `Essa já é a pasta de saves de ${name}.`,
  restoreFailed: (msg: string) => `Não consegui trazer os saves: ${msg}. Feche o jogo e tente de novo.`,
  invalidCopy: 'Cópia de save inválida.',
  copyGone: 'Essa cópia não existe mais.',

  noteManual: 'guardada por você',
  noteBeforeRestore: (label: string) => `antes de trazer saves de ${label}`,
  noteBeforeVersion: (up: boolean, tag: string) => `antes de ${up ? 'atualizar' : 'voltar'} para ${tag}`,
  noteBeforeRemove: 'antes de remover',

  installGameFirst: 'Instale o jogo antes dos providers.',
  versionNotFound: (tag: string) => `Versão ${tag} não encontrada.`,
  noRelease: (repo: string) => `${repo} ainda não tem release publicada.`,
  noMatchingAsset: (tag: string, pattern: string) => `A versão ${tag} não tem arquivo que combine com "${pattern}".`,
  lowSpace: (name: string, size: string, needed: string, free: string) =>
    `Pouco espaço para ${name}: o arquivo tem ${size} e a instalação precisa de cerca de ${needed} livres; há ${free} no disco dos ports.`,
  checksumMismatch: (name: string, tag: string) =>
    `O arquivo baixado de ${name} ${tag} não confere com a soma SHA-256 publicada na release. Nada foi instalado; tente de novo.`,
  setupStep: (name: string, step: number, total: number) => `Setup de ${name}${total > 1 ? ` (${step}/${total})` : ''}`,
  stepFailed: (what: string, code: number, log: string) => `${what} terminou com erro (código ${code}). Detalhes em ${log}`,
  removeFailed: (msg: string) => `Não consegui remover: ${msg}`,

  gameNotReady: 'O jogo ainda não está pronto.',
  pickProvider: 'Escolha um provider.',
  installBeforePlay: (name: string) => `Instale ${name} antes de jogar.`,
  invalidPlay: 'Forma de jogar inválida.',
  prepareOf: (name: string) => `Preparo de ${name}`,
  playWith: (name: string) => `Jogar com ${name}`
}
