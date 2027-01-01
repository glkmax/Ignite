# Providers (ports)

> English: [README.md](README.md). Referência completa (em inglês), com como escrever os scripts: [docs/PROVIDERS.md](../../docs/PROVIDERS.md). Como contribuir um provider (issue ou PR): [CONTRIBUTING.md](../../CONTRIBUTING.md).

Cada provider é um repositório do GitHub. As versões são as **releases** dele. O launcher:

- lista as releases e avisa quando sai uma versão nova (nunca atualiza sozinho: o jogador clica em Atualizar);
- com "Mostrar pre-releases" marcado, as pre-releases também aparecem e podem ser instaladas;
- instala baixando o arquivo da release, extraindo em `<pasta dos ports>\<id>` e rodando o `setup` (se houver);
- ao atualizar, extrai a versão nova **por cima** da pasta: arquivos criados pelo jogador (configurações, saves) ficam;
- Jogar roda o `play` do provider escolhido.

A pasta dos ports é perguntada no primeiro Instalar (padrão: `ports` ao lado do launcher) e pode ser trocada
em Ajustes enquanto não houver provider instalado.

Este arquivo (`providers.json`) fica em `resources\providers` dentro da pasta do launcher instalado.
Pode editar com o launcher aberto: ele recarrega sozinho.

## Campos

| Campo | Obrigatório | O que é |
|---|---|---|
| `id` | sim | identificador: letras minúsculas, números e hífen. Vira o nome da subpasta. Não mude depois de publicado. |
| `name` | sim | nome na tela. Texto simples ou um por idioma (ver [Textos por idioma](#textos-por-idioma)) |
| `description` | não | uma ou duas frases. Texto simples ou um por idioma |
| `repo` | sim | `"dono/repositorio"` para o GitHub, ou o endereço https do repositório num servidor Gitea/Forgejo (ex.: `"https://git.gtahub.st/gamingwithhomie69/larpcity"`; pode colar o link da página de releases). Também aceita uma lista: `["larpcity/larp", "https://git.gtahub.st/gamingwithhomie69/larpcity"]` = o primeiro é o principal e os outros são reservas, na ordem; a reserva só é usada quando o anterior não carrega ou não tem nenhuma versão com o arquivo do port, e toda verificação tenta o principal primeiro de novo. Repositório público. Só baixa do próprio servidor do repositório. Se a release publica `SHA256SUMS.txt`, `<arquivo>.sha256` ou outros `sha256*.txt` (um por pacote, ex.: `sha256.txt` e `sha256-amd.txt`), o launcher confere o arquivo baixado antes de extrair |
| `gpu` | não | `"nvidia"` ou `"amd"`: o provider só aparece em PCs com essa placa de vídeo (continua aparecendo se já estiver instalado) |
| `devPick` | não | `true`: selo "Escolha do dev" (dourado), a recomendação do desenvolvedor do Ignite, para port que o PortWatch não acompanha. O "Recomendado" do PortWatch continua valendo ao lado. |
| `icon` | não | Caminho de uma imagem no repositório principal (`.png`, `.jpg`, `.webp`, `.gif` ou `.ico`), usada como ícone do port. Sem ele, vale o avatar do dono do repositório no GitHub. |
| `asset` | não | arquivo da release na **primeira** instalação; curinga `*` e `?`. Padrão `"*.zip"`. Se mais de um arquivo bater, vale o de nome mais curto (o pacote completo; as variantes acrescentam ao nome): `"LarpMoreBetter-*.zip"` pega `LarpMoreBetter-0.8.1.zip`, não `LarpMoreBetter-0.8.1-dropin-from-0.8.0.zip`. Aceita .zip, .7z e .tar.gz; outro arquivo (ex.: um `MiniXS.exe` solto) é copiado para a pasta do port como está, com o nome da release. Pacotes de outro sistema (`linux`, `macos`, `mac`, `osx` ou `darwin` no nome, entre `-`, `_` ou `.`) nunca entram, a menos que o curinga peça: `"Clancy-*.zip"` ignora `Clancy-1.7.0-linux.zip`, e uma release que só tem ele nem aparece na lista |
| `updateAsset` | não | arquivo usado quando o provider **já está instalado** (ex.: o `...-UPDATE.zip`). Sem ele, usa sempre `asset` |
| `preserve` | não | lista de arquivos/pastas que uma atualização nunca sobrescreve se já existirem (saves, configurações). Ex.: `["data", "options.ini"]` |
| `saves` | não | pasta onde o port grava os saves de verdade: dentro da pasta do port (`"{port}/data/7952987A/saves"`) ou, se o port grava no AppData, a pasta dele lá, com pelo menos dois níveis (`"{localappdata}/victory/data/7952987A/saves"`). Use a mesma que o port usa sozinho, para o jogador achar os saves que já tem. Liga a aba **Saves** da ficha: abrir a pasta, guardar cópia, trazer saves de outro port ou de uma cópia. O launcher guarda uma cópia sozinho antes de atualizar, voltar versão, remover ou trazer saves. Ex.: `"{port}/data/7952987A/saves"` |
| `graphics` | não | o `settings.ini` do port (o que a família do Larp grava em `data\\<TitleId>\\`, ao lado da pasta de saves). Liga a aba **Gráficos** da ficha e o perfil de gráficos global. Mesmas raízes de `saves`, terminando num arquivo `.ini`. Ex.: `"{port}/data/7952987A/settings.ini"` |
| `savesWith` | não | pastas ao lado da de saves que fazem parte do save e vão junto nas cópias e ao trazer saves. Só nomes de pasta. Ex. do MiniXS, que precisa de `saves\` e `storage\` juntas: `["storage"]`. Se a origem não tem uma delas, a do port fica como está |
| `setup` | não | ação (ou lista, em ordem) que roda depois de cada instalação/atualização; precisa terminar com código 0 |
| `beforePlay` | não | ação (ou lista) que roda e termina **antes de cada Jogar**, ex.: reapontar a pasta do jogo. Se falhar, não abre o jogo |
| `play` | sim | ação que abre o jogo. Com **lista**, cada item vira um botão (cada um precisa de `label`) |

Se o arquivo da release tiver uma única pasta na raiz (comum no GitHub), o launcher entra nela ao extrair.

## Textos por idioma

O launcher abre em inglês, ou em português em Windows do Brasil (o jogador troca em Ajustes). Os textos que
aparecem na tela (`name`, `description` e o `label` das ações) aceitam texto simples, igual para todos, ou um
objeto com um texto por idioma:

```json
"description": {
  "en": "LarpCity port for NVIDIA cards (Windows).",
  "pt-BR": "Port do LarpCity para placas NVIDIA (Windows)."
}
```

| Chave | Idioma |
|---|---|
| `en` | inglês |
| `pt-BR` | português do Brasil |

Vale o texto do idioma atual; se ele faltar, o inglês; se o inglês também faltar, o primeiro da lista.
Só essas duas chaves são aceitas, e nenhum texto pode ficar vazio. Trocar o idioma em Ajustes troca os textos na hora.

## Ações (`setup`, `play`)

Em JSON a barra invertida é dobrada: escreva `\\` nos caminhos (ou use `/`, que o Windows também aceita).

Forma curta: só o caminho, `"play": "{port}\\jogar.bat"`. Forma completa:

```json
"play": {
  "run": "{port}\\jogar.bat",
  "args": ["{game}", "--fullscreen"],
  "cwd": "{port}",
  "console": false,
  "env": { "MEU_PROVIDER_MODO": "release" }
}
```

- `run`: `.exe` roda direto; `.bat`/`.cmd` pelo `cmd.exe`; `.ps1` pelo PowerShell (`-ExecutionPolicy Bypass`).
- `cwd`: pasta de trabalho. Padrão: a pasta do arquivo em `run`.
- `console`: `true` mostra a janela preta (bom para `.bat` que pergunta algo). Padrão `false`.
- `env`: variáveis extras.
- `label`: nome do botão (só em `play` com mais de uma forma de jogar). Texto simples ou um por idioma (ver [Textos por idioma](#textos-por-idioma)).
- `admin`: pede permissão de administrador (janela UAC). Se o jogador recusar, é erro — a menos que `optional` seja `true`.
- `optional` (setup): falhou ou foi recusado? segue em frente.
- `once` (setup): roda só na primeira instalação, não nas atualizações.
- `ini` + `set` (setup e beforePlay, no lugar de `run`): grava chaves num arquivo `chave = valor` sem mexer no resto (comentários, outras chaves). Cria o arquivo se não existir. Ex.: `{ "ini": "{port}/launcher.ini", "set": { "game_dir": "{game}" } }` aponta o launcher do port para a pasta do jogo.
- `gpu` (setup e beforePlay): `"nvidia"` ou `"amd"` — o passo só roda quando o launcher detecta essa placa de vídeo (para testar: variável `LAUNCHER_GPU=nvidia`).
- `json` + `set` (setup e beforePlay, no lugar de `run`): como o `ini`, para um arquivo de configuração JSON. Chave com ponto entra em objeto dentro de objeto (`"paths.gameDir"` → `{ "paths": { "gameDir": … } }`), criando o que faltar; o resto do arquivo fica. Cria o arquivo se não existir; se o arquivo não for um JSON válido, para com erro em vez de sobrescrever. Ex.: `{ "json": "{port}\\launcher-config.json", "set": { "paths.gameDir": "{game}" } }` (VODKA).
- `unless` (junto com `ini`, `json` ou `text`): caminho de um arquivo ou pasta; o passo é pulado enquanto ele existir (Suspect).
- `text` + `content` (setup e beforePlay, no lugar de `run`): grava o arquivo inteiro com esse texto, para um port que lê só um valor dele. Cria o arquivo se não existir. Ex.: `{ "text": "{port}/game-dir.txt", "content": "{game}" }` (Larp More Better).
- `clancy` (só em `play`, para ports do Clancy): `"series-x"`, `"series-s"` ou `"ini"`. Joga direto, sem abrir o launcher do Clancy, mas do mesmo jeito que o botão PLAY dele: lê as escolhas do `{port}/launcher.ini`, grava o `settings.ini` e o `menu_style.ini` do jogo em `{port}/data/<TitleId>/`, passa as mesmas variáveis `CLANCY_*` (pasta de dados, DLSS/FSR/XeSS, pular intro, mouse…) e roda `{port}/bin/clancy.exe run <jogo> --execute --console <valor>`. `"ini"` usa o console escolhido no launcher do Clancy. A saída vai para `{port}/logs/play.log` e `play-out.log`, sem janela. `run` é opcional (padrão `{port}/bin/clancy.exe`). Ex.: `{ "label": "Series X", "clancy": "series-x" }`.

Tudo que `setup` e `play` rodam usa `/` nos caminhos sem problema (`{port}/bin/x.ps1`).

Marcadores (valem em `run`, `args`, `cwd`, `env`, `ini`/`json`/`set`/`text`/`content`, `saves` e `graphics`):

| Marcador | Vira |
|---|---|
| `{game}` | pasta do jogo |
| `{exe}` | caminho do `game_scarlett_master.exe` |
| `{port}` | pasta deste provider (`<pasta dos ports>\<id>`) |
| `{ports}` | pasta dos ports |
| `{appdata}` | `%APPDATA%` (`AppData\Roaming`) |
| `{localappdata}` | `%LOCALAPPDATA%` (`AppData\Local`) |

Os scripts também recebem as variáveis `LAUNCHER_GAME_DIR`, `LAUNCHER_GAME_EXE`, `LAUNCHER_PORT_DIR`,
`LAUNCHER_PORTS_DIR`, `LAUNCHER_PORT_ID` e `LAUNCHER_PORT_VERSION` (tag instalada).

A saída do `setup` e do `beforePlay` vai para `data\logs\provider-<id>.log`, ao lado do launcher.

## Limites do GitHub

Sem login, o GitHub aceita 60 consultas por hora por computador. O launcher consulta ao abrir, a cada 6 horas
e no botão Verificar, com cache (resposta "sem mudança" não conta no limite). Repositório privado não funciona.
