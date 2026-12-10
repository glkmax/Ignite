# Providers (ports)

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
| `name` | sim | nome na tela |
| `description` | não | uma ou duas frases |
| `repo` | sim | `"dono/repositorio"`, como na URL do GitHub (repositório público) |
| `asset` | não | arquivo da release na **primeira** instalação; curinga `*` e `?`. Padrão `"*.zip"`. Aceita .zip, .7z e .tar.gz |
| `updateAsset` | não | arquivo usado quando o provider **já está instalado** (ex.: o `...-UPDATE.zip`). Sem ele, usa sempre `asset` |
| `preserve` | não | lista de arquivos/pastas que uma atualização nunca sobrescreve se já existirem (saves, configurações). Ex.: `["data", "options.ini"]` |
| `saves` | não | pasta dos saves, dentro da pasta do port (começa com `{port}/`). Liga a aba **Saves** da ficha: abrir a pasta, guardar cópia, trazer saves de outro port ou de uma cópia. O launcher guarda uma cópia sozinho antes de atualizar, voltar versão, remover ou trazer saves. Ex.: `"{port}/data/7952987A/saves"` |
| `setup` | não | ação (ou lista, em ordem) que roda depois de cada instalação/atualização; precisa terminar com código 0 |
| `beforePlay` | não | ação (ou lista) que roda e termina **antes de cada Jogar**, ex.: reapontar a pasta do jogo. Se falhar, não abre o jogo |
| `play` | sim | ação que abre o jogo. Com **lista**, cada item vira um botão (cada um precisa de `label`) |

Se o arquivo da release tiver uma única pasta na raiz (comum no GitHub), o launcher entra nela ao extrair.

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
- `label`: nome do botão (só em `play` com mais de uma forma de jogar).
- `admin`: pede permissão de administrador (janela UAC). Se o jogador recusar, é erro — a menos que `optional` seja `true`.
- `optional` (setup): falhou ou foi recusado? segue em frente.
- `once` (setup): roda só na primeira instalação, não nas atualizações.
- `ini` + `set` (setup e beforePlay, no lugar de `run`): grava chaves num arquivo `chave = valor` sem mexer no resto (comentários, outras chaves). Cria o arquivo se não existir. Ex.: `{ "ini": "{port}/launcher.ini", "set": { "game_dir": "{game}" } }` aponta o launcher do port para a pasta do jogo.
- `gpu` (setup e beforePlay): `"nvidia"` ou `"amd"` — o passo só roda quando o launcher detecta essa placa de vídeo (para testar: variável `LAUNCHER_GPU=nvidia`).

Tudo que `setup` e `play` rodam usa `/` nos caminhos sem problema (`{port}/bin/x.ps1`).

Marcadores (valem em `run`, `args`, `cwd` e `env`):

| Marcador | Vira |
|---|---|
| `{game}` | pasta do jogo |
| `{exe}` | caminho do `game_scarlett_master.exe` |
| `{port}` | pasta deste provider (`<pasta dos ports>\<id>`) |
| `{ports}` | pasta dos ports |

Os scripts também recebem as variáveis `LAUNCHER_GAME_DIR`, `LAUNCHER_GAME_EXE`, `LAUNCHER_PORT_DIR`,
`LAUNCHER_PORTS_DIR`, `LAUNCHER_PORT_ID` e `LAUNCHER_PORT_VERSION` (tag instalada).

A saída do `setup` vai para `%APPDATA%\<launcher>\logs\provider-<id>.log`.

## Limites do GitHub

Sem login, o GitHub aceita 60 consultas por hora por computador. O launcher consulta ao abrir, a cada 6 horas
e no botão Verificar, com cache (resposta "sem mudança" não conta no limite). Repositório privado não funciona.
