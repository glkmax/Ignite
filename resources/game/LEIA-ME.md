# install.json — passos de instalação do jogo

> English: [README.md](README.md)

Fica em `resources\game` dentro do launcher instalado. É relido a cada instalação (não precisa reabrir o launcher).
Não faz parte deste repositório nem das releases: cada usuário fornece o seu.

Para começar, copie o [`install.example.json`](install.example.json) para `install.json` e preencha com a sua
própria fonte. O exemplo só tem links de exemplo (`example.com`) e o magnet vazio; mostra todos os tipos de passo,
inclusive o `move` que põe o `game_scarlett_master.exe` na raiz da pasta do jogo.

```json
{
  "steps": [
    { "id": "jogo", "label": "Baixando o jogo", "type": "magnet", "magnet": "magnet:?xt=urn:btih:..." },
    { "id": "partes", "label": "Baixando arquivos", "type": "download", "urls": ["https://..."] },
    { "id": "extrair", "label": "Extraindo", "type": "extract", "archive": "{game}/_launcher_tmp/x.part1.rar" }
  ]
}
```

É uma lista de passos, rodada em ordem. O 1º passo `magnet` é o jogo; outros `magnet` baixam extras (baixa com aria2 na pasta
escolhida pelo jogador). Os demais rodam depois dele. Passo concluído é gravado: se falhar,
"tentar de novo" continua do que faltou.

`{game}` = pasta do jogo. Todo caminho precisa ficar dentro dela. Quando o torrent tem pasta própria (o aria2 baixa em
`<pasta escolhida>\<nome do torrent>`), `{game}` é essa pasta, não a escolhida pelo jogador: extras, executável e
ports ficam junto dos arquivos do jogo. Torrent de um arquivo só continua na pasta escolhida.

## Tipos de passo

| type | campos | o que faz |
|---|---|---|
| `magnet` | `magnet`, `to` | 1º item = o jogo (vazio = "link não configurado"); nos demais baixa o torrent para `to` (padrão `{game}`) |
| `download` | `urls` (lista) ou `url`, `to` (pasta, padrão `{game}`) | baixa por http(s); arquivo já baixado é pulado |
| `extract` | `archive`, `to` (padrão `{game}`), `flatten` (padrão true) | extrai com 7-Zip (.rar em partes: aponte para a parte 1). `flatten`: se houver uma pasta única na raiz, usa o conteúdo dela |
| `move` | `from`, `to` | move/renomeia |
| `delete` | `paths` (lista) ou `path` | apaga arquivos/pastas |

Cada passo tem `id` (único, não mude depois de publicado) e `label` (texto na tela).

## Trocar a origem no futuro
- Por enquanto o 1º passo precisa ser o magnet: sem ele, o launcher mostra "link não configurado" e não instala.
- Download dos .rar virar magnet: troque o `magnet` do 1º item e apague os passos `download`/`extract`.

Atenção: links do Discord CDN expiram (parâmetros `ex`/`hm`). Link vencido dá HTTP 403/404 e o launcher avisa.
