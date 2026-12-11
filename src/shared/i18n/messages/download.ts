/** Textos: área "download". `ptBR` precisa ter as mesmas chaves e parâmetros que `en`. */
export const en = {
  // game.config
  videoCredit: 'Background art and logo: official game material',

  // download-manager
  pickFolderNotRoot: 'Pick a folder, not the root of the drive.',
  fileExists: (name: string) => `There's already a file named "${name}" there. Pick another name.`,
  notConfigured: "The game link isn't set up yet.",
  notEnoughSpaceStart: (size: string, exact: boolean, free: string) =>
    `Not enough space: the game needs ${exact ? '' : 'about '}${size} and this drive has ${free} free. Pick another folder or free up some space.`,
  cantChangeFolder: "Can't change the folder while a download is in progress.",
  stopBeforeAdopt: 'Stop or cancel the download before pointing to an installed game.',
  notReady: "The game isn't ready yet.",
  exeNotConfigured: "The game executable isn't set up yet.",
  exeInvalidPath: 'Invalid executable path.',
  exeNotFound: (path: string) => `Executable not found: ${path}`,
  aria2NotRunning: "aria2 isn't running.",
  engineStopped: (msg: string) => `The download engine stopped: ${msg}`,
  notEnoughSpaceRunning: (needed: string, free: string) =>
    `Not enough space: ${needed} left to download and only ${free} free. Free up some space or pick another folder.`,

  // aria2-process / aria2-rpc
  aria2NotFound: (path: string) => `aria2c not found at ${path}`,
  aria2Exited: (code: number | null, stderr: string) => `aria2 exited (code ${code}): ${stderr}`,
  aria2NoRpc: (err: string) => `aria2 didn't respond over RPC: ${err}`,
  wsOpenFailed: 'failed to open WebSocket',
  aria2ConnectionClosed: 'connection to aria2 closed',
  aria2Disconnected: 'aria2 disconnected',
  aria2Timeout: (method: string) => `aria2 ${method}: timed out`,

  // status-map
  errorCodes: {
    '2': 'Connection timed out. Check your internet and try again.',
    '3': 'Resource not found.',
    '6': 'Network error.',
    '9': 'Not enough disk space.',
    '13': 'File already exists.',
    '15': "Couldn't open a file for writing.",
    '16': "Couldn't create the folder or file.",
    '17': 'Disk read/write error.'
  } as Record<string, string>,
  metadataNoDownload: 'Torrent metadata arrived, but the download never started.',
  extraNoPeers: 'Nobody is sharing the extra files right now (2 minutes with no data). Try again later.',
  unknownError: 'Unknown download error.',
  verifyUnavailable: "The game files can only be checked when the launcher downloaded the game and its .torrent is still in the game folder.",
  verifyFailed: (msg: string) => `Couldn't check the files: ${msg}`,
  repairUnavailable: 'Nothing to repair: check the files first.',

  // post-install: install.json
  planFile: 'file',
  planMissing: (file: string) => `No install.json at ${file}.`,
  planUnreadable: (file: string, msg: string) => `${file} wasn't accepted: ${msg}`,
  planNoMagnet: (file: string) => `${file} has no game link: its first step has to be "type": "magnet", with the link in "magnet".`,
  planRequiredText: 'required (text)',
  planNeedsList: 'must be a list with at least 1 item',
  planInvalidJson: (msg: string) => `invalid JSON (${msg})`,
  planNeedsObject: 'must be an object',
  planNeedsArray: 'must be a list',
  defaultMagnetLabel: 'Downloading the game',
  planIdChars: 'use letters, numbers, - and _',
  planIdRepeated: (id: string) => `"${id}" is repeated`,
  planMagnetPrefix: 'must start with "magnet:?"',
  planBundledName: 'The install plan included with the launcher',
  planBundledBroken: (msg: string) => `The install plan included with the launcher couldn't be read (${msg}). Download the launcher again.`,
  planHttpOnly: (url: string) => `only http(s) for now: ${url}`,
  planUnknownType: (type: string) => `"${type}" unknown (use magnet, download, extract, move or delete)`,
  pathOutsideGame: (value: string) => `Path outside the game folder: ${value}`,

  // post-install: download
  noFileNameInUrl: "Couldn't work out the file name from the URL.",
  linkExpiredHint: ' (link expired? generate a new one)',
  downloadFailed: (name: string, status: number, hint: string) => `Failed to download ${name}: HTTP ${status}${hint}`,
  incomplete: (name: string, got: number, total: number) => `${name} came in incomplete (${got} of ${total} bytes)`,

  // post-install: extract
  sevenZipNotFound: '7z.exe not found (expected in resources/bin).',
  sevenZipOpenFailed: (msg: string) => `Couldn't start 7-Zip: ${msg}`,
  sevenZipFailed: (code: number | null, line: string | undefined) => `7-Zip failed (code ${code})${line ? `: ${line}` : ''}`,
  archiveNotFound: (path: string) => `File not found: ${path}`
}

export const ptBR: typeof en = {
  videoCredit: 'Arte de fundo e logo: material oficial do jogo',

  pickFolderNotRoot: 'Escolha uma pasta, não a raiz do disco.',
  fileExists: (name: string) => `Já existe um arquivo chamado "${name}" aí. Escolha outro nome.`,
  notConfigured: 'Link do jogo ainda não configurado.',
  notEnoughSpaceStart: (size: string, exact: boolean, free: string) =>
    `Espaço insuficiente: o jogo precisa de ${exact ? '' : 'cerca de '}${size} e há ${free} livres nesse disco. Escolha outra pasta ou libere espaço.`,
  cantChangeFolder: 'Não dá para trocar a pasta com o download em andamento.',
  stopBeforeAdopt: 'Pare ou cancele o download antes de apontar um jogo já instalado.',
  notReady: 'O jogo ainda não está pronto.',
  exeNotConfigured: 'Executável do jogo ainda não configurado.',
  exeInvalidPath: 'Caminho do executável inválido.',
  exeNotFound: (path: string) => `Executável não encontrado: ${path}`,
  aria2NotRunning: 'aria2 não está rodando.',
  engineStopped: (msg: string) => `O motor de download parou: ${msg}`,
  notEnoughSpaceRunning: (needed: string, free: string) =>
    `Espaço insuficiente: faltam baixar ${needed} e há ${free} livres. Libere espaço ou escolha outra pasta.`,

  aria2NotFound: (path: string) => `aria2c não encontrado em ${path}`,
  aria2Exited: (code: number | null, stderr: string) => `aria2 saiu (código ${code}): ${stderr}`,
  aria2NoRpc: (err: string) => `aria2 não respondeu no RPC: ${err}`,
  wsOpenFailed: 'falha ao abrir WebSocket',
  aria2ConnectionClosed: 'conexão com aria2 encerrada',
  aria2Disconnected: 'aria2 desconectado',
  aria2Timeout: (method: string) => `aria2 ${method}: tempo esgotado`,

  errorCodes: {
    '2': 'A conexão expirou. Verifique a internet e tente de novo.',
    '3': 'Recurso não encontrado.',
    '6': 'Falha de rede.',
    '9': 'Espaço em disco insuficiente.',
    '13': 'Arquivo já existe.',
    '15': 'Não foi possível abrir um arquivo para escrita.',
    '16': 'Não foi possível criar a pasta ou o arquivo.',
    '17': 'Erro de leitura/escrita no disco.'
  },
  metadataNoDownload: 'Os metadados do torrent chegaram, mas o download não começou.',
  extraNoPeers: 'Ninguém está compartilhando os arquivos extras agora (2 minutos sem dados). Tente de novo mais tarde.',
  unknownError: 'Erro desconhecido no download.',
  verifyUnavailable: 'Os arquivos só podem ser conferidos quando o launcher baixou o jogo e o .torrent dele ainda está na pasta do jogo.',
  verifyFailed: (msg: string) => `Não foi possível conferir os arquivos: ${msg}`,
  repairUnavailable: 'Nada para reparar: confira os arquivos antes.',

  planFile: 'arquivo',
  planMissing: (file: string) => `Não há install.json em ${file}.`,
  planUnreadable: (file: string, msg: string) => `${file} não foi aceito: ${msg}`,
  planNoMagnet: (file: string) => `${file} não tem o link do jogo: o 1º passo precisa ser "type": "magnet", com o link em "magnet".`,
  planRequiredText: 'obrigatório (texto)',
  planNeedsList: 'precisa ser uma lista com pelo menos 1 item',
  planInvalidJson: (msg: string) => `JSON inválido (${msg})`,
  planNeedsObject: 'precisa ser um objeto',
  planNeedsArray: 'precisa ser uma lista',
  defaultMagnetLabel: 'Baixando o jogo',
  planIdChars: 'use letras, números, - e _',
  planIdRepeated: (id: string) => `"${id}" repetido`,
  planMagnetPrefix: 'precisa começar com "magnet:?"',
  planBundledName: 'O plano de instalação incluído no launcher',
  planBundledBroken: (msg: string) => `O plano de instalação incluído no launcher não abriu (${msg}). Baixe o launcher de novo.`,
  planHttpOnly: (url: string) => `só http(s) por enquanto: ${url}`,
  planUnknownType: (type: string) => `"${type}" desconhecido (use magnet, download, extract, move ou delete)`,
  pathOutsideGame: (value: string) => `Caminho fora da pasta do jogo: ${value}`,

  noFileNameInUrl: 'Não consegui descobrir o nome do arquivo na URL.',
  linkExpiredHint: ' (link expirado? gere um novo)',
  downloadFailed: (name: string, status: number, hint: string) => `Falha ao baixar ${name}: HTTP ${status}${hint}`,
  incomplete: (name: string, got: number, total: number) => `${name} veio incompleto (${got} de ${total} bytes)`,

  sevenZipNotFound: '7z.exe não encontrado (esperado em resources/bin).',
  sevenZipOpenFailed: (msg: string) => `Não consegui abrir o 7-Zip: ${msg}`,
  sevenZipFailed: (code: number | null, line: string | undefined) => `7-Zip falhou (código ${code})${line ? `: ${line}` : ''}`,
  archiveNotFound: (path: string) => `Arquivo não encontrado: ${path}`
}
