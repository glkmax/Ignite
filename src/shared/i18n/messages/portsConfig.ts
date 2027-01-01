/**
 * Textos: área "portsConfig" (validação do providers.json, rede do GitHub/Gitea, extração, execução
 * das ações, diálogos e erros de IPC do processo main). `ptBR` precisa ter as mesmas chaves e parâmetros que `en`.
 */
export const en = {
  /** validação do providers.json (config.ts); o local do erro ("provider "x".repo") fica como está */
  config: {
    invalidJson: (detail: string, backslashHint: boolean) =>
      `providers.json isn't valid JSON: ${detail}.${backslashHint ? ' In paths, use \\\\ (double backslash) or /.' : ''}`,
    root: 'root',
    expectedRoot: 'expected { "providers": [ ... ] }',
    required: 'required',
    mustBeText: 'must be text',
    mustBeObject: 'must be an object',
    needsOneAction: 'needs at least one action',
    labelPerPlay: 'with more than one way to play, each one needs a "label"',
    iniSetObject: 'must be an object { "key": "value" } with at least one key',
    iniBadKey: (key: string) => `invalid key "${key}"`,
    actionShape: 'must be text or an object { "run": ... }',
    iniOnlyInSetup: 'only allowed in setup and beforePlay',
    unlessOnlyWithFile: 'only allowed together with ini, json or text',
    runOrIni: 'use only one of "run", "ini", "json" or "text"',
    clancyOnlyInPlay: 'only allowed in play',
    clancyValue: 'use "series-x", "series-s" or "ini" (the console chosen in launcher.ini)',
    textList: 'must be a list of strings',
    envObject: 'must be an object { "NAME": "value" }',
    trueOrFalse: 'must be true or false',
    gpuValue: 'use "nvidia" or "amd"',
    pathList: 'must be a list of paths (text)',
    savesWithNeedsSaves: 'needs "saves"',
    savesWithName: (name: string) => `"${name}" must be the name of a folder next to the saves folder (no slashes)`,
    savesInsidePort:
      'must be a folder inside the port ("{port}/data/saves") or the port\'s own folder in AppData, at least two levels down ("{localappdata}/my-port/saves")',
    iconFile: 'must be the path of an image in the repository (.png, .jpg, .webp, .gif or .ico), like "launcher/icons/icon.png"',
    buildId: 'must be the build id from the site\'s address, like "victory-bogdy" (letters, numbers, ".", "_" and "-")',
    graphicsFile:
      'must be an .ini file inside the port ("{port}/data/7952987A/settings.ini") or in the port\'s own folder in AppData ("{localappdata}/my-port/data/settings.ini")',
    optiscalerDir: 'must be the folder of the port\'s executable, relative to the port folder: "." or "bin"',
    idFormat: 'use only lowercase letters, numbers and hyphens (e.g. "provider-1")',
    idRepeated: (id: string) => `"${id}" is used more than once`,
    repoCount: 'use one repository or a list of 1 to 5',
    repoFormat: 'use "owner/repository" (GitHub) or the repository\'s https address (Gitea/Forgejo)',
    repoRepeated: 'repository listed more than once',
    unknownToken: (token: string, value: string) => `providers.json: unknown placeholder {${token}} in "${value}"`,
    /** texto com uma versão por idioma: { "en": "...", "pt-BR": "..." } */
    localizedShape: 'must be text or an object { "en": "...", "pt-BR": "..." }',
    localizedEmpty: 'needs a text for at least one language',
    localizedUnknown: (key: string, known: string) => `unknown language "${key}" (use ${known})`,
    localizedBlank: "can't be empty"
  },
  /** GitHub ou Gitea/Forgejo (github.ts); `site` null = GitHub */
  net: {
    downloadOutsideServer: (host: string) => `Refused a download address outside the port's server: ${host}`,
    noConnection: (site: string | null) => `Can't reach ${site ?? 'GitHub'} right now.`,
    repoNotFound: (repo: string, site: string | null) => `Repository ${repo} not found on ${site ?? 'GitHub'} (or it's private).`,
    rateLimited: (when: string | null) =>
      `GitHub is limiting requests from this computer. ${when ? `Try again at ${when}.` : 'Try again later.'}`,
    httpError: (site: string | null, status: number, repo: string) => `${site ?? 'GitHub'} returned ${status} for ${repo}.`,
    checksumDownloadFailed: (status: number) => `Couldn't download the SHA-256 checksum (${status}).`,
    checksumTooLarge: 'SHA-256 checksum file is too large.',
    downloadFailed: (status: number) => `Download failed (${status}).`,
    serverTrouble: (site: string | null, status: number | null) =>
      `${site ?? 'GitHub'} is having trouble sending this version${status ? ` (error ${status})` : ''}. Ignite tried several times: try again later or pick another version.`,
    downloadCanceled: 'Download canceled.',
    downloadIncomplete: 'Download incomplete; try again.'
  },
  /** extract.ts; `detail` = última linha de erro do tar */
  extract: {
    cannotStart: (detail: string) => `Couldn't extract: ${detail}`,
    failed: (detail: string, code: number | null) => `Couldn't extract the archive (${detail || `exit code ${code}`}).`
  },
  /** runner.ts; `label` = qual passo (ex.: "Setup de X") */
  runner: {
    fileNotFound: (label: string, file: string) => `${label}: ${file} not found`,
    folderMissing: (label: string, dir: string) => `${label}: folder ${dir} doesn't exist`
  },
  /** index.ts: diálogos e validação dos argumentos que chegam pelo IPC */
  main: {
    windowTitle: 'Ignite',
    unauthorizedOrigin: 'unauthorized origin',
    invalidArg: (what: string) => `invalid ${what}`,
    argCopy: 'copy',
    argOption: 'option',
    argValue: 'value',
    invalidLimit: 'invalid limit',
    invalidOption: 'invalid option',
    invalidVersion: 'invalid version',
    invalidSavesSource: 'invalid saves source',
    portsDirTitle: 'Choose the ports folder (each port goes in its own subfolder)',
    useThisFolder: 'Use this folder',
    installDirTitle: 'Where should the game be installed?',
    installHere: 'Install here',
    gameFolderField: 'Game folder',
    httpsOnly: 'Only https links can open outside the launcher.',
    pageOutsideServer: "Refused an address outside the port's server.",
    importSavesTitle: 'Choose the port folder to bring the saves from (or the saves folder itself)',
    importSavesButton: 'Bring saves from this folder',
    locateTitle: (exe: string) => `Where is ${exe}?`,
    locateNotFound: (exe: string) => `${exe} isn't in that folder. Choose the folder that contains it.`
  },
  /** preload */
  preload: {
    invalidChannel: 'invalid channel'
  }
}

export const ptBR: typeof en = {
  config: {
    invalidJson: (detail: string, backslashHint: boolean) =>
      `providers.json não é um JSON válido: ${detail}.${backslashHint ? ' Nos caminhos, use \\\\ (barra dobrada) ou /.' : ''}`,
    root: 'raiz',
    expectedRoot: 'esperava { "providers": [ ... ] }',
    required: 'obrigatório',
    mustBeText: 'precisa ser texto',
    mustBeObject: 'precisa ser objeto',
    needsOneAction: 'precisa ter pelo menos uma ação',
    labelPerPlay: 'com mais de uma forma de jogar, cada uma precisa de "label"',
    iniSetObject: 'precisa ser objeto { "chave": "valor" } com pelo menos uma chave',
    iniBadKey: (key: string) => `chave inválida "${key}"`,
    actionShape: 'precisa ser texto ou objeto { "run": ... }',
    iniOnlyInSetup: 'só vale em setup e beforePlay',
    unlessOnlyWithFile: 'só vale junto com ini, json ou text',
    runOrIni: 'use só um entre "run", "ini", "json" e "text"',
    clancyOnlyInPlay: 'só vale em play',
    clancyValue: 'use "series-x", "series-s" ou "ini" (o console escolhido no launcher.ini)',
    textList: 'precisa ser lista de textos',
    envObject: 'precisa ser objeto { "NOME": "valor" }',
    trueOrFalse: 'precisa ser true ou false',
    gpuValue: 'use "nvidia" ou "amd"',
    pathList: 'precisa ser lista de caminhos (texto)',
    savesWithNeedsSaves: 'precisa de "saves"',
    savesWithName: (name: string) => `"${name}" precisa ser o nome de uma pasta ao lado da de saves (sem barras)`,
    savesInsidePort:
      'precisa ser uma pasta dentro do port ("{port}/data/saves") ou a pasta do port no AppData, com pelo menos dois níveis ("{localappdata}/meu-port/saves")',
    iconFile: 'precisa ser o caminho de uma imagem no repositório (.png, .jpg, .webp, .gif ou .ico), como "launcher/icons/icon.png"',
    buildId: 'precisa ser o id do build no endereço do site, como "victory-bogdy" (letras, números, ".", "_" e "-")',
    graphicsFile:
      'precisa ser um arquivo .ini dentro do port ("{port}/data/7952987A/settings.ini") ou na pasta do port no AppData ("{localappdata}/meu-port/data/settings.ini")',
    optiscalerDir: 'precisa ser a pasta do executável do port, relativa à pasta dele: "." ou "bin"',
    idFormat: 'use só letras minúsculas, números e hífen (ex.: "provider-1")',
    idRepeated: (id: string) => `"${id}" repetido`,
    repoCount: 'use um repositório ou uma lista de 1 a 5',
    repoFormat: 'use "dono/repositorio" (GitHub) ou o endereço https do repositório (Gitea/Forgejo)',
    repoRepeated: 'repositório repetido na lista',
    unknownToken: (token: string, value: string) => `providers.json: marcador desconhecido {${token}} em "${value}"`,
    localizedShape: 'precisa ser texto ou objeto { "en": "...", "pt-BR": "..." }',
    localizedEmpty: 'precisa ter o texto de pelo menos um idioma',
    localizedUnknown: (key: string, known: string) => `idioma desconhecido "${key}" (use ${known})`,
    localizedBlank: 'não pode ficar vazio'
  },
  net: {
    downloadOutsideServer: (host: string) => `Endereço de download fora do servidor do port recusado: ${host}`,
    noConnection: (site: string | null) => `Sem conexão com ${site ?? 'o GitHub'} agora.`,
    repoNotFound: (repo: string, site: string | null) => `Repositório ${repo} não encontrado ${site ? `em ${site}` : 'no GitHub'} (ou é privado).`,
    rateLimited: (when: string | null) => `O GitHub limitou as consultas deste computador. Tente de novo ${when ? `às ${when}` : 'mais tarde'}.`,
    httpError: (site: string | null, status: number, repo: string) => {
      const s = site ?? 'o GitHub'
      return `${s.charAt(0).toUpperCase()}${s.slice(1)} respondeu ${status} para ${repo}.`
    },
    checksumDownloadFailed: (status: number) => `Não consegui baixar a soma SHA-256 (${status}).`,
    checksumTooLarge: 'Arquivo de soma SHA-256 grande demais.',
    downloadFailed: (status: number) => `Download falhou (${status}).`,
    serverTrouble: (site: string | null, status: number | null) =>
      `${site ?? 'O GitHub'} está com problema para enviar esta versão${status ? ` (erro ${status})` : ''}. O Ignite tentou várias vezes: tente mais tarde ou escolha outra versão.`,
    downloadCanceled: 'Download cancelado.',
    downloadIncomplete: 'Download incompleto; tente de novo.'
  },
  extract: {
    cannotStart: (detail: string) => `Não consegui extrair: ${detail}`,
    failed: (detail: string, code: number | null) => `Não consegui extrair o arquivo (${detail || `código ${code}`}).`
  },
  runner: {
    fileNotFound: (label: string, file: string) => `${label}: não achei ${file}`,
    folderMissing: (label: string, dir: string) => `${label}: a pasta ${dir} não existe`
  },
  main: {
    windowTitle: 'Ignite',
    unauthorizedOrigin: 'origem não autorizada',
    invalidArg: (what: string) => `${what} inválido`,
    argCopy: 'cópia',
    argOption: 'opção',
    argValue: 'valor',
    invalidLimit: 'limite inválido',
    invalidOption: 'opção inválida',
    invalidVersion: 'versão inválida',
    invalidSavesSource: 'origem dos saves inválida',
    portsDirTitle: 'Escolha a pasta dos ports (cada port fica numa subpasta dela)',
    useThisFolder: 'Usar esta pasta',
    installDirTitle: 'Onde instalar o jogo?',
    installHere: 'Instalar aqui',
    gameFolderField: 'Pasta do jogo',
    httpsOnly: 'Só links https abrem fora do launcher.',
    pageOutsideServer: 'Endereço fora do servidor do port recusado.',
    importSavesTitle: 'Escolha a pasta do port de onde vêm os saves (ou a própria pasta de saves)',
    importSavesButton: 'Trazer saves desta pasta',
    locateTitle: (exe: string) => `Onde está o ${exe}?`,
    locateNotFound: (exe: string) => `Não achei o ${exe} nessa pasta. Escolha a pasta onde ele está.`
  },
  preload: {
    invalidChannel: 'canal inválido'
  }
}
