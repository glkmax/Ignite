/** Texts: "servers" area. `ptBR` needs the same keys and parameters as `en`. */
export const en = {
  title: 'Servers',
  ports: 'Ports',
  screens: 'Screens',
  search: 'Search servers',
  refresh: 'Refresh',
  refreshing: 'Refreshing',
  updated: (ago: string) => `Updated ${ago}`,
  filters: { all: 'All', playing: 'With players' },
  mod: 'Multiplayer',
  allMods: 'Every multiplayer',
  modOption: (name: string, n: string) => `${name} (${n})`,
  loading: 'Looking for servers…',
  empty: 'No servers are open right now.',
  nobody: 'Nobody is playing right now.',
  noneHere: 'No servers of this multiplayer right now.',
  noMatch: (q: string) => `No servers match "${q}".`,
  unavailable: (names: string) => `Couldn't read the server list of ${names}. Check your connection and refresh.`,
  players: 'Players',
  playersOf: (n: string, max: string) => `${n} of ${max}`,
  playersOn: (n: string, max: string) => `${n} of ${max} players`,
  inReview: 'number under review',
  inReviewNote: 'The multiplayer itself is still checking this number.',
  full: 'Full',
  access: 'Access',
  accessName: { open: 'Open', whitelist: 'Whitelist', password: 'Password', account: 'With an account' },
  accessNote: {
    open: 'Anyone can join.',
    whitelist: 'Only players the server approved can join.',
    password: 'You need the password of whoever runs the server.',
    account: 'You sign in with a free account of the multiplayer.'
  },
  official: 'Official',
  version: 'Server version',
  tags: 'Tags',
  join: 'Join',
  open: (name: string) => `Open ${name}`,
  openNote: 'Pick the server there',
  download: (name: string) => `Get ${name}`,
  downloadNote: 'Opens its website',
  howTitle: 'How joining works',
  missingTitle: (name: string) => `You need ${name} to join`,
  missing: (name: string) => [
    `${name} is a separate program. Ignite does not download or install it: the button opens its website.`,
    'After installing it, open it once, come back here and refresh.'
  ],
  how: {
    fastermp: [
      'FasterMP is a mod that goes inside a port, and its program installs it there.',
      'Its website covers VODKA, VODKA Continued, Larp More Better and Clancy. The port needs native mods turned on.'
    ],
    vimp: ['VI:MP opens the game with the port you chose in it and joins the server.', 'It needs game version 1.0.2.1.'],
    leonidamp: [
      'LeonidaMP has no link that opens a server: the button opens its launcher, and you pick the server there.',
      'It works with LarpCity (Larp), VODKA and Coroq, and the launcher must be the same version as the server.'
    ],
    americasm: ['AmericasM opens the game and joins the server.', 'It uses its own game settings, not the ones of the ports in Ignite.']
  },
  site: (name: string) => `${name} website`,
  invalidServer: 'This server cannot be opened. Refresh the list.',
  notInstalled: (name: string) => `${name} is not installed on this PC.`
}

export const ptBR: typeof en = {
  title: 'Servidores',
  ports: 'Ports',
  screens: 'Telas',
  search: 'Buscar servidor',
  refresh: 'Atualizar lista',
  refreshing: 'Atualizando',
  updated: (ago: string) => `Atualizada ${ago}`,
  filters: { all: 'Todos', playing: 'Com jogadores' },
  mod: 'Multiplayer',
  allMods: 'Todos os multiplayers',
  modOption: (name: string, n: string) => `${name} (${n})`,
  loading: 'Procurando servidores…',
  empty: 'Nenhum servidor aberto agora.',
  nobody: 'Ninguém está jogando agora.',
  noneHere: 'Nenhum servidor deste multiplayer agora.',
  noMatch: (q: string) => `Nenhum servidor com "${q}".`,
  unavailable: (names: string) => `Não deu para ler a lista de servidores de ${names}. Confira a conexão e atualize a lista.`,
  players: 'Jogadores',
  playersOf: (n: string, max: string) => `${n} de ${max}`,
  playersOn: (n: string, max: string) => `${n} de ${max} jogadores`,
  inReview: 'número em verificação',
  inReviewNote: 'O próprio multiplayer ainda está conferindo este número.',
  full: 'Cheio',
  access: 'Acesso',
  accessName: { open: 'Aberto', whitelist: 'Whitelist', password: 'Com senha', account: 'Com conta' },
  accessNote: {
    open: 'Qualquer pessoa pode entrar.',
    whitelist: 'Só entra quem o servidor aprovou.',
    password: 'É preciso ter a senha de quem cuida do servidor.',
    account: 'Você entra com uma conta gratuita do multiplayer.'
  },
  official: 'Oficial',
  version: 'Versão do servidor',
  tags: 'Etiquetas',
  join: 'Entrar',
  open: (name: string) => `Abrir ${name}`,
  openNote: 'Escolha o servidor lá',
  download: (name: string) => `Obter ${name}`,
  downloadNote: 'Abre o site dele',
  howTitle: 'Como funciona',
  missingTitle: (name: string) => `Para entrar, é preciso ter o ${name}`,
  missing: (name: string) => [
    `O ${name} é um programa à parte. O Ignite não o baixa nem instala: o botão abre o site dele.`,
    'Depois de instalar, abra-o uma vez, volte aqui e atualize a lista.'
  ],
  how: {
    fastermp: [
      'O FasterMP é um mod que fica dentro de um port, e o programa dele o instala lá.',
      'O site dele cita VODKA, VODKA Continued, Larp More Better e Clancy. O port precisa estar com os mods nativos ligados.'
    ],
    vimp: ['O VI:MP abre o jogo com o port que você escolheu nele e entra no servidor.', 'Precisa da versão 1.0.2.1 do jogo.'],
    leonidamp: [
      'O LeonidaMP não tem link que abra um servidor: o botão abre o launcher dele, e você escolhe o servidor lá.',
      'Funciona com LarpCity (Larp), VODKA e Coroq, e o launcher precisa ser da mesma versão do servidor.'
    ],
    americasm: ['O AmericasM abre o jogo e entra no servidor.', 'Ele usa as próprias configurações do jogo, não as dos ports do Ignite.']
  },
  site: (name: string) => `Site do ${name}`,
  invalidServer: 'Não dá para abrir este servidor. Atualize a lista.',
  notInstalled: (name: string) => `O ${name} não está instalado neste PC.`
}
