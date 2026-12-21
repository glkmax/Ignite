/** Textos: área "portsMain". `ptBR` precisa ter as mesmas chaves e parâmetros que `en`. */
export const en = {
  // botões de jogar
  playOption: (n: number) => `Option ${n}`,
  play: 'Play',

  // providers e pasta dos ports
  unknownProvider: 'Unknown provider.',
  removeInstalledFirst: 'Remove the installed providers before changing the ports folder.',
  unknownVersion: 'unknown version',
  pickNotRoot: 'Pick a folder, not the root of a drive.',
  pickOutsideGame: 'Pick a folder outside the game folder.',
  providerDirOutside: 'Provider folder is outside the ports folder.',

  // saves
  savesDirOutsidePort: (name: string) => `The saves folder for ${name} must be inside the port folder or the port's own AppData folder.`,
  noSavesDir: (name: string) => `${name} doesn't declare a saves folder in providers.json.`,
  installFirst: (name: string) => `Install ${name} first.`,
  installBeforeRestore: (name: string) => `Install ${name} before bringing in saves.`,
  nothingToBackup: (name: string) => `${name} has no saves to back up yet.`,

  // gráficos
  noGraphicsFile: (name: string) => `${name} doesn't declare its settings.ini in providers.json.`,
  graphicsFileOutsidePort: (name: string) => `The settings.ini for ${name} must be inside the port folder or the port's own AppData folder.`,
  graphicsNotCreated: (name: string) => `${name} hasn't created its settings.ini yet: play it once, then come back.`,
  graphicsUnknownOption: (name: string, key: string) => `${name} doesn't have the option "${key}".`,
  graphicsBadValue: (name: string, label: string, value: string) => `${name} doesn't accept "${value}" for ${label}.`,
  graphicsLauncherRefused: (name: string, label: string, why: 'upscalerOff' | 'frameGenerationOff' | 'qualityUltra' | 'value') =>
    ({
      upscalerOff: `${label} needs the upscaler on in ${name}: pick DLSS or FSR first.`,
      frameGenerationOff: `${label} needs frame generation on in ${name}: turn it on first.`,
      qualityUltra: `${name}'s ultra quality is on and sets ${label} on every Play: turn it off in ${name}'s launcher to choose.`,
      value: `${name} doesn't offer that value for ${label}.`
    })[why],
  noGraphicsProfile: 'No graphics profile saved yet.',
  graphicsNothingToSave: (name: string) => `${name}'s settings.ini lists no graphics options.`,
  graphicsProfileOf: (name: string) => `Graphics profile on ${name}`,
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

  // OptiScaler
  optiNotSupported: (name: string) => `${name} doesn't offer OptiScaler.`,
  optiNoRelease: "Couldn't find an OptiScaler release with the .7z package.",
  optiNotPackage: "The downloaded file isn't the OptiScaler package (no OptiScaler.dll inside). Nothing was installed.",
  optiChecksum: (tag: string) =>
    `The downloaded OptiScaler ${tag} doesn't match the SHA-256 checksum GitHub lists for it. Nothing was installed; try again.`,
  optiConflict: (name: string, files: string[]) =>
    `OptiScaler would overwrite files of ${name}: ${files.join(', ')}. Nothing was installed.`,
  optiNotInstalled: (name: string) => `The launcher didn't install OptiScaler in ${name}.`,
  optiDirOutside: (name: string) => `The OptiScaler folder of ${name} must be inside the port folder.`,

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
  unknownVersion: 'versão desconhecida',
  pickNotRoot: 'Escolha uma pasta, não a raiz do disco.',
  pickOutsideGame: 'Escolha uma pasta fora da pasta do jogo.',
  providerDirOutside: 'Pasta do provider fora da pasta dos ports.',

  savesDirOutsidePort: (name: string) => `A pasta de saves de ${name} precisa ficar dentro da pasta do port ou na pasta do port no AppData.`,
  noSavesDir: (name: string) => `${name} não declara a pasta de saves no providers.json.`,
  installFirst: (name: string) => `Instale ${name} antes.`,
  installBeforeRestore: (name: string) => `Instale ${name} antes de trazer saves.`,
  nothingToBackup: (name: string) => `${name} ainda não tem saves para guardar.`,

  noGraphicsFile: (name: string) => `${name} não declara o settings.ini no providers.json.`,
  graphicsFileOutsidePort: (name: string) => `O settings.ini de ${name} precisa ficar dentro da pasta do port ou na pasta do port no AppData.`,
  graphicsNotCreated: (name: string) => `${name} ainda não criou o settings.ini: jogue uma vez e volte aqui.`,
  graphicsUnknownOption: (name: string, key: string) => `${name} não tem a opção "${key}".`,
  graphicsBadValue: (name: string, label: string, value: string) => `${name} não aceita "${value}" em ${label}.`,
  graphicsLauncherRefused: (name: string, label: string, why: 'upscalerOff' | 'frameGenerationOff' | 'qualityUltra' | 'value') =>
    ({
      upscalerOff: `${label} precisa do upscaler ligado no ${name}: escolha DLSS ou FSR antes.`,
      frameGenerationOff: `${label} precisa da geração de quadros ligada no ${name}: ligue antes.`,
      qualityUltra: `A qualidade ultra do ${name} está ligada e põe ${label} a cada Jogar: desligue no launcher do ${name} para escolher.`,
      value: `${name} não oferece esse valor em ${label}.`
    })[why],
  noGraphicsProfile: 'Ainda não há perfil de gráficos guardado.',
  graphicsNothingToSave: (name: string) => `O settings.ini de ${name} não lista nenhuma opção de gráficos.`,
  graphicsProfileOf: (name: string) => `Perfil de gráficos em ${name}`,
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

  optiNotSupported: (name: string) => `${name} não oferece o OptiScaler.`,
  optiNoRelease: 'Não achei release do OptiScaler com o pacote .7z.',
  optiNotPackage: 'O arquivo baixado não é o pacote do OptiScaler (não tem o OptiScaler.dll). Nada foi instalado.',
  optiChecksum: (tag: string) =>
    `O OptiScaler ${tag} baixado não confere com a soma SHA-256 que o GitHub lista para ele. Nada foi instalado; tente de novo.`,
  optiConflict: (name: string, files: string[]) =>
    `O OptiScaler sobrescreveria arquivos de ${name}: ${files.join(', ')}. Nada foi instalado.`,
  optiNotInstalled: (name: string) => `O launcher não instalou o OptiScaler em ${name}.`,
  optiDirOutside: (name: string) => `A pasta do OptiScaler de ${name} precisa ficar dentro da pasta do port.`,

  gameNotReady: 'O jogo ainda não está pronto.',
  pickProvider: 'Escolha um provider.',
  installBeforePlay: (name: string) => `Instale ${name} antes de jogar.`,
  invalidPlay: 'Forma de jogar inválida.',
  prepareOf: (name: string) => `Preparo de ${name}`,
  playWith: (name: string) => `Jogar com ${name}`
}
