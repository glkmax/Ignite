import { t } from './i18n'

/**
 * Configuração do jogo. É o único arquivo que precisa mudar para trocar de jogo.
 * O magnet fica aqui (lido só no processo principal) e nunca é enviado pelo renderer.
 */
export interface GameConfig {
  /** Nome exibido no launcher e usado na pasta padrão de instalação. */
  name: string
  /** Sobrelinha curta acima do nome (gênero, temporada, edição). */
  /** frase curta acima do nome do jogo; vazia = não aparece */
  tagline: string
  /** Opcional: o magnet agora vive em resources/game/install.json. Se preenchido aqui, vale este. */
  magnet: string
  /**
   * Tamanho estimado do download em bytes, mostrado antes do torrent informar o real
   * e usado para checar o espaço em disco ao escolher a pasta. Se o magnet tiver `xl=`, ele vale mais.
   */
  estimatedSize: number
  /** Nome da pasta criada dentro do local que o jogador escolher ao clicar em Instalar. */
  installFolderName: string
  /**
   * Caminho do executável relativo à pasta do jogo. Também é o arquivo procurado
   * quando o jogador escolhe "Já tenho o jogo instalado".
   */
  executable: string
  /** Argumentos passados ao executável ao clicar em Jogar. */
  launchArgs: string[]
  /** Crédito do vídeo de fundo (exibido nas configurações). */
  /** crédito da arte de fundo; url null = só texto, sem link */
  videoCredit: { label: () => string; url: string | null }
}

/**
 * Magnet de teste (Sintel, curta de domínio público da Blender Foundation).
 * Ativado com a variável de ambiente LAUNCHER_TEST_MAGNET=1 durante o desenvolvimento.
 */
export const TEST_MAGNET =
  'magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Sintel' +
  '&tr=udp%3A%2F%2Fexplodie.org%3A6969&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce' +
  '&tr=udp%3A%2F%2Ftracker.torrent.eu.org%3A451%2Fannounce&tr=wss%3A%2F%2Ftracker.webtorrent.dev' +
  '&ws=https%3A%2F%2Fwebtorrent.io%2Ftorrents%2F'

export const gameConfig: GameConfig = {
  name: 'Ignite',
  tagline: '',
  magnet: '',
  estimatedSize: 208 * 1024 ** 3, // 208 GB só do jogo (base 1024, como o Explorador do Windows mostra)
  installFolderName: 'GameVI',
  executable: 'game_scarlett_master.exe',
  launchArgs: [],
  // label é função: o texto vem do dicionário no idioma atual, resolvido ao montar o estado
  videoCredit: { label: () => t().download.videoCredit, url: null }
}
