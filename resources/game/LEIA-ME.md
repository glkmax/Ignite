# install.json — passos de instalação do jogo

> English: [README.md](README.md)

Fica em `resources\game` dentro do launcher instalado. É relido a cada instalação (não precisa reabrir o launcher).
Não faz parte deste repositório nem das releases: cada usuário fornece o seu.

```json
{
  "steps": [
    { "id": "jogo", "label": "Baixando o jogo", "type": "magnet", "magnet": "magnet:?xt=urn:btih:..." },
    { "id": "partes", "label": "Baixando arquivos", "type": "download", "urls": ["https://..."] },
    { "id": "extrair", "label": "Extraindo", "type": "extract", "archive": "{game}/_launcher_tmp/x.part1.rar" }
  ]
}
```

É uma lista de passos, rodada em ordem. O passo `magnet` precisa ser o **primeiro** (baixa com aria2 na pasta
escolhida pelo jogador). Os demais rodam depois dele. Passo concluído é gravado: se falhar,
"tentar de novo" continua do que faltou.

`{game}` = pasta do jogo. Todo caminho precisa ficar dentro dela.

## Tipos de passo

| type | campos | o que faz |
|---|---|---|
| `magnet` | `magnet` | só como 1º item; baixa o torrent. Vazio = "link não configurado" |
| `download` | `urls` (lista) ou `url`, `to` (pasta, padrão `{game}`) | baixa por http(s); arquivo já baixado é pulado |
| `extract` | `archive`, `to` (padrão `{game}`), `flatten` (padrão true) | extrai com 7-Zip (.rar em partes: aponte para a parte 1). `flatten`: se houver uma pasta única na raiz, usa o conteúdo dela |
| `move` | `from`, `to` | move/renomeia |
| `delete` | `paths` (lista) ou `path` | apaga arquivos/pastas |

Cada passo tem `id` (único, não mude depois de publicado) e `label` (texto na tela).

## Trocar a origem no futuro
- Um único download no lugar do magnet: troque o 1º item por um passo `download`.
- Download dos .rar virar magnet: troque o `magnet` do 1º item e apague os passos `download`/`extract`.
- (Ainda não existe `magnet` fora do 1º item — peça quando precisar.)

Atenção: links do Discord CDN expiram (parâmetros `ex`/`hm`). Link vencido dá HTTP 403/404 e o launcher avisa.
