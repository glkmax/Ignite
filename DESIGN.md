---
name: Ignite (launcher) — identidade Sunset Neon
colors:
  fundo: "#1f0034"
  superficie: "#2a0746"
  rebaixo: "#170027"
  vidro: "rgba(52,0,86,0.55)"
  tinta: "#fff4e6"
  tinta-2: "#c9b4dd"
  tinta-3: "#a891c0"
  linha: "rgba(255,244,230,0.12)"
  linha-forte: "rgba(248,79,163,0.40)"
  acao-gradiente: "linear-gradient(90deg,#e642b7,#ff5e94 40%,#ff844c 75%,#ffc560)"
  acao-texto: "#340056"
  ok: "#2ec4b6"
  alerta: "#ffc560"
  erro: "#ff9a9a"
  foco: "#2ec4b6"
---

# Design System: Launcher

Fonte da identidade: o guia "Sunset Neon" do jogo (paleta medida no logo e no wallpaper oficiais,
fonte GTA Art Deco). Partes 1–5 descrevem **o que o código tem hoje** (tokens em
`src/renderer/src/styles/tokens.css`, componentes em `src/renderer/src/components/`).
A Parte 6 traz **as regras daqui pra frente**. A Parte 7 é a rotina de verificação.

## 1. Atmosfera

**Sunset Neon.** O fundo é o wallpaper oficial animado (câmera que se aproxima devagar dos personagens);
a interface é vidro roxo-profundo por cima, com o contorno rosa da borda do logo. Para jogador no PC,
janela de 1024×600 a 1920×1080, que quer saber em 5 segundos quanto falta e o que clicar.

- **Material:** vidro roxo (`--vidro`, blur 14px) só no painel de comando; véu roxo (nunca preto) sobre o céu.
- **Luz:** o céu do wallpaper é a luz. Glow rosa só no CTA e no traço de progresso; sombra só no que flutua
  por cima de tudo: a gaveta e a lista aberta do select.
- **Ação:** o gradiente rosa → laranja do "VI" (`--acao-gradiente`), só no CTA e no progresso.
- **Voz:** GTA Art Deco (400 e 500) em tudo. Títulos, botões e rótulos em maiúsculas com tracking aberto;
  texto corrido em caixa normal.

Vidro e glow existem porque o guia de identidade pede; não se espalham para outros elementos.
Tema: **só escuro, por decisão.** O céu é o palco; tema claro apagaria o wallpaper.

## 2. Cores e papéis

| Token | Valor | Papel |
|---|---|---|
| `--fundo` | `#1f0034` | fundo da janela (também `backgroundColor` do BrowserWindow) |
| `--superficie` | `#2a0746` | gaveta de ajustes |
| `--rebaixo` | `#170027` | campo, botão desabilitado |
| `--vidro` | roxo 55% | painel de comando |
| `--tinta` / `-2` / `-3` | `#fff4e6` / `#c9b4dd` / `#a891c0` | texto principal / apoio / rótulo |
| `--linha` / `-forte` | creme 12% / rosa 40% | separadores / contorno de painel e botão |
| `--acao-gradiente` (+ texto) | rosa → dourado / `#340056` | CTA e progresso |
| `--titulo-gradiente` | rosa → dourado | nome do jogo (texto recortado) |
| `--ok` / `--foco` | `#2ec4b6` | pronto, anel de foco |
| `--alerta` / `--erro` | dourado / `#ff9a9a` | só estado |
| `--gv-*` | paleta do logo | fonte dos papéis acima; não usar direto em componente |

## 3. Tipografia

- **GTA Art Deco** local (`src/renderer/src/assets/fonts`), `font-display: block` (sem troca visível).
- Escala 1,25 a partir de 16: 13 · 16 · 20 · 25 · 31 · 39 · 49 · 61.
- Nome do jogo: 500, maiúsculo, +0,12em, `clamp(39px, 4.6vw, 61px)`, gradiente recortado com glow.
- CTA: 500, maiúsculo, +0,14em, 20px. Rótulos e botão-texto: 13px, 500, maiúsculo, +0,1em.
- Subtítulo e notas: caixa normal (texto longo em maiúscula cansa).
- **A fonte não tem algarismos tabulares** (o "1" tem metade do "0"). Todo número que muda passa pelo
  componente `Tabular`, que põe cada dígito numa célula `.dig` de 0,66em (largura do "0"). Há teste E2E
  que mede isso.

## 4. Componentes

- **CTA (`.cta`):** pílula de 56px, gradiente de ação, texto `#340056`, glow; hover sobe 2px e cresce 3%;
  pulsa quando o jogo está pronto. Verbo do que acontece ("Instalar", "Pausar", "Retomar", "Jogar",
  "Tentar de novo"). Um por tela.
- **Botão texto (`.botao-texto`):** 44px, maiúsculo 13px, sublinhado rosa no hover. Destrutivo pede
  segundo clique (`data-perigo`), sem modal.
- **Botão contorno (`.botao`) e campo (`.campo`):** pílula de 44px, borda rosa 1,5px; hover com rosa 15%.
- **Select (`select.campo`):** fechado é o campo pílula, hover como o do botão, com o chevron da lucide
  (traço 2, tinta-3) no lugar da seta do Windows; aberto, o chevron gira e fica rosa. A lista aberta é do
  launcher (`appearance: base-select`), não a do sistema, mas o select continua nativo (teclado, digitar
  para achar, leitor de tela). Lista: `--superficie`, borda rosa 1,5px, raio `--r-painel`, `--sombra-flutuante`
  (é a exceção à regra de nunca juntar borda e sombra: flutua por cima do vidro e da gaveta, como a gaveta),
  opções de 44px com raio `--r-item`, hover rosa 15%. A escolhida leva o **ponto da versão escolhida** da linha
  do tempo (rosa com miolo dourado): escolher é o mesmo gesto nos dois lugares. O valor que deixa outro decidir
  ("Padrão do port", "Automático") vai em cima, separado por `<hr>`, marcado com `data-padrao`, e fica em
  tinta-3 quando é o escolhido (lê como "não mexi"). Abre e fecha em 150ms (opacidade + 4px). Esc com a lista
  aberta fecha só a lista, nunca a gaveta por trás (`inOpenSelect`).
- **Interruptor (`.interruptor`):** 44×24, `role="switch"`, ligado em rosa cheio. Só para opção que o port aceita
  exatamente `off`/`on`; com um terceiro valor ("boost") continua select. Três estados como no arquivo:
  ligado, desligado e padrão do port (tracejado e apagado, porque o launcher não sabe qual é); fora do padrão,
  "Padrão" ao lado devolve a escolha ao port.
- **Painel de comando (`.comando`):** vidro, borda rosa 1px, raio 14px. Único painel da tela.
- **Instrumento:** rótulo + valor 16px tabular. Quatro lado a lado: velocidade, restante, baixado, conexões.
  Enquanto há download por fazer (antes de instalar, baixando, pausado, erro), o **limite de download** é o 5º
  instrumento: rótulo "Limite" e o select pílula de 44px (o mesmo valor dos Ajustes; padrão "Sem limite").
  Com ele, a goteira cai para 16px, "Baixado" mostra só o que já veio (o total no título) e, com o centro
  abaixo de 540px (janela perto de 1024), Conexões sai da linha. A barra não muda de altura.
- **Progresso (`ProgressTimeline`):** pílula de 10px; o gradiente fica parado e é revelado por `clip-path`
  (a cor diz onde o download está); cabeça redonda creme com glow; pronto = verde-água. Indeterminado = varredura.
- **Barra de título:** logo de contorno a 18px (tamanho em que fica nítido) + nome em rosa, +0,3em;
  configurações, minimizar, maximizar (duplo clique na barra também), fechar (hover rosa-choque).
- **Linha de port (`.provider`):** rádio nativo estilizado, nome maiúsculo + linha de situação
  (instalada em verde-água, versão nova em dourado, erro em `--erro`). Escolhida = a dupla borda do logo
  (contorno rosa-choque + listra laranja no topo), raio `--r-item` 10px. Barra fina de gradiente durante o download.
  Rádio, ícone do port (32px) e nome a 8px um do outro; sem espaço, o selo desce para baixo do nome (o nome não
  é cortado por ele).
- **Ícone do port (`.port-icone`):** imagem real do repositório de cada port (o avatar do dono no GitHub, ou o
  arquivo que o `icon` do providers.json aponta). Quadrado com raio `--r-item`, fundo `--rebaixo` e a linha fina
  do vidro por dentro, sem brilho: o neon é do Ignite, não da imagem dos outros. 32px na linha, 48px na ficha (à
  esquerda do título). Sem imagem (sem rede, servidor fora do GitHub): a inicial na letra de título, `--tinta-2`.
- **Busca (`.busca`):** campo pílula de 44px com ícone de lupa e a tecla `/` à direita; `/` ou Ctrl+F focam,
  Esc limpa. Sem acento e sem diferenciar maiúsculas; procura em nome, descrição, repositório e id.
- **Filtros (`.filtro`):** três pílulas de 44px (Todos · Instalados · Atualizar) com a contagem; a contagem de
  "Atualizar" fica dourada quando há versão nova. Tracking 0,06em (as três cabem na coluna de 1024px).
- **Linha do tempo de versões (`.linha-versoes`):** um ponto por versão num fio rosa. Ponto vazio = antiga,
  dourado = mais nova que a instalada, verde-água = instalada, rosa com brilho = escolhida. A linha da versão é
  um rádio (escolher versão = clicar nela) com tag em 20px, selos e data · tamanho. Embaixo, o changelog.
- **Selo (`.selo`):** pílula de contorno, 13px maiúsculo: instalada (verde-água), mais nova (dourado),
  pre-release (neutro), sem arquivo (erro).
- **Changelog (`.md`):** markdown do GitHub montado como elementos (nunca HTML da release). 16px, tinta-2,
  negrito em tinta; títulos 13px maiúsculos; marcador de lista rosa; citação com fio rosa à esquerda; link
  sublinhado rosa (abre no navegador, só https). Código em **mono do sistema** (a GTA Art Deco não serve para
  código; é a única outra família). Recolhido em 6 linhas com fade; "Mostrar tudo". Release bilíngue mostra a
  parte em português primeiro, com "Original" ao lado.
- **Abas da ficha (`.aba`):** Versões · Saves · Gráficos (só nos ports com `graphics` no providers.json), rótulo 13px maiúsculo; a escolhida em tinta com traço de
  gradiente embaixo. As duas ocupam o mesmo lugar (rolam por dentro); o rodapé com Jogar não muda. A aba
  escolhida vale para todos os ports (quem compara saves continua em Saves ao trocar de port).
- **Saves (`.saves`):** a ficha lê os saves ao abrir o port (para a pergunta do save mais novo) e a aba usa a
  mesma leitura (relê ao abrir a aba). A linha do save diz a missão e, como o jogo mostra, quanto do jogo foi
  feito (2 casas, "48,51% do jogo", lido do cabeçalho do arquivo de dados do save), se foi automático e quando
  foi salvo; vale para os saves de agora, os de outros ports, as cópias e a pergunta do save mais novo. Em cima, os saves de agora (arquivos · tamanho · alterados há X · caminho) com
  Abrir pasta / Guardar cópia. Embaixo, "Trazer saves para X": os atuais de outros ports (selo "atuais")
  e as cópias guardadas (port, versão em display, quando e por quê). Trazer e Apagar pedem segundo clique;
  os "Trazer" ficam numa coluna só (a linha sem lixeira guarda o lugar dela). Trazer sempre guarda os
  saves de agora numa cópia antes; o launcher também guarda antes de atualizar, voltar versão e remover.
- **Save mais novo em outro port (`.save-novo`):** ao abrir um port instalado, se outro port instalado tem um save
  mais recente (pela data que o jogo grava no save; sem ela, a dos arquivos; diferença de até 1 min é o mesmo
  save) ou este ainda não tem nenhum, a ficha pergunta, entre a descrição e as abas: "Port Um v1.0.0 tem um save
  mais novo. Trazer para Port Dois?". Não é card: é uma linha entre dois fios `--linha`, com 16px de respiro
  em cima e embaixo (8px em janela baixa, até 680px), com o **anel dourado**
  da linha do tempo (mais novo = dourado, para versão e para save). Pergunta na 1ª linha; na 2ª, a missão e quando
  foi salvo e "aqui: salvo em …". Os botões ficam numa coluna à direita, centralizados na altura das duas linhas: "Trazer save" (botão contorno, um clique, porque a linha já é a pergunta;
  os saves daqui viram cópia antes, como na aba) e o X "Agora não" (ícone de 44px com nome). Sem espaço, a missão
  corta antes da data. Some com o port ocupado. "Agora não" e "Trazer" encerram aquele par de saves na sessão;
  save novo lá ou aqui pergunta de novo. Depois de trazer, a mesma linha mostra o resultado em verde-água por 6s.
  Com o aviso estreito (até 560px, janela perto de 1024) os botões descem para a 2ª linha, ao lado da data, e a
  pergunta fica numa linha só: em 1024×600 a linha do tempo continua com ≥ 120px (há teste).
- **Gráficos (`.graficos`):** em cima, o perfil global (guardar as configurações deste port; aplicar o perfil
  com a contagem de mudanças; aplicar sozinho ao jogar) e o que ficou de fora e por quê (o port não tem a opção
  ou não aceita o valor). Embaixo, as opções que o próprio `settings.ini` do port descreve: nome, chave em mono
  do sistema e o select ou interruptor; as "não testadas" num `<details>`. Sem card: é uma lista. A aba
  inteira rola (perfil, avisos e opções juntos): com a janela baixa, a lista nunca fica espremida embaixo.
  Opção que fica no launcher do próprio port (o launcher.ini do Clancy) tem o controle de sempre e, embaixo da
  chave, em nota, "Fica no launcher do Clancy": trocar aqui troca lá. Sem uso agora (o modo com o upscaler
  desligado) ou travada (qualidade ultra do Clancy): sem controle, o valor ou "sem uso" à direita.
- **Ação de versão:** "Atualizar para vX" / "Voltar para vX" em botão contorno no rodapé da ficha; o CTA
  continua sendo Jogar. Nunca atualiza sem clique.
- **Gaveta (`SettingsDrawer`):** 400px à direita, `--superficie`, borda rosa à esquerda, Esc fecha.

## 5. Layout

- Janela 1280×720 (mín. 1024×600), sem moldura do SO; barra de título própria de 40px.
- Margem lateral `clamp(24px, 3.4vw, 56px)`; base 8px.
- Moldura no canto inferior esquerdo: logo VI → (sobrelinha dourada, se `tagline` existir) → nome → subtítulo.
- Painel de comando em grade 12, goteira 24: **3 / 6 / 3** (número / instrumentos + progresso / ações).
- Movimento 150–260ms; `prefers-reduced-motion` troca o vídeo pela capa estática e corta animações.

## 6. Regras daqui pra frente

### 6.1 Moldura
Logo VI + sobrelinha dourada maiúscula (opcional, `tagline` na config; hoje vazia) + nome do jogo em gradiente + **uma** linha de subtítulo que diz
o que está acontecendo agora, com número quando houver.

### 6.2 Estrutura dominante

| Tela | Estrutura dominante | Por quê |
|---|---|---|
| Início | **Progresso = câmera**: percentual grande, pílula de gradiente, e o wallpaper se aproxima dos personagens conforme baixa | baixar é a única coisa que importa até o jogo estar pronto; o fundo andar junto faz o progresso ser sentido |
| Pós-download | o mesmo painel, com a lista de passos no lugar dos instrumentos | continuidade |
| Ports (jogo pronto) | **Índice + prontuário** no painel de vidro, que ocupa a altura (a moldura encolhe numa linha: logo 48–80px ao lado do nome e do subtítulo). Índice (5 col.; 4 a partir de 1440px): título com total, Verificar, busca, filtros, lista que rola, rodapé com Pasta do jogo / dos ports. Ficha (resto, separada por linha de 1px, nunca outro card): nome, repositório · situação, GitHub / Pasta / Remover, descrição, **linha do tempo das versões com changelog** (rola), rodapé com a ação de versão e o CTA | o catálogo precisa aguentar 50+ ports (busca e filtro, não rolar uma faixa estreita), e com o port escolhido a pergunta é *o que muda se eu instalar ou atualizar*: o changelog é o miolo |
| Ajustes | gaveta lateral com grupos empilhados | configuração é rara |

Nova tela (notícias, patch notes)? Estrutura própria (linha do tempo vertical, pilha), nunca grade de cards
e nunca card dentro do painel de vidro.

### 6.2.1 Catálogo de ports: regras
- Índice e ficha começam e terminam na mesma linha (topos e rodapés alinhados; há teste).
- A página nunca rola: rolam a lista do índice e a linha do tempo.
- Consulta ao GitHub sob demanda: ao abrir, só os instalados e o escolhido (o limite sem login é 60/h);
  os outros quando o jogador os escolhe (espera 400 ms, para a seta não disparar uma consulta por linha).
  O changelog não vai no estado: a ficha pede (`provider:notes`) quando muda o port ou a consulta.
- "Escolhida: vX" no rodapé só quando diz algo que a linha do tempo não diz.

### 6.3 Números
Sempre via `Tabular`. "—" quando não há dado, "calculando" até a EMA estabilizar.

### 6.4 Um bloco de ação
Só o CTA (e o traço de progresso) usam o gradiente. Todo o resto é tinta, vidro e linha rosa.

### 6.5 Imagem e ícones
Fundo: wallpaper oficial em `public/media/bg.mp4` (ida e volta de 20s, keyframe a cada 8 quadros;
o download usa a ida, o fim do download toca a volta). Capa estática em `bg.jpg`. Logo grande:
`assets/img/logo-vi.png`; pequeno: `logo-vi-contorno.png` (só pequeno, senão pixeliza).
Ícones só `lucide-react`, traço 1,75–2. Ícone do app: logo sobre `#340056`. A exceção é o ícone de cada port,
que é imagem real do repositório dele (ver `.port-icone`).

### 6.6 Acessibilidade
Texto sobre o wallpaper sempre em cima do véu ou do vidro; texto do CTA `#340056` (nunca branco pequeno
sobre rosa); foco verde-água de 2px; alvos ≥ 44px (CTA 56px); `role="progressbar"`;
`prefers-reduced-motion` respeitado.

## 7. Rotina de verificação visual

1. `node <skill cara-propria>/scripts/varredura.mjs src/renderer` sem ERRO (os avisos de vidro têm porquê escrito).
2. `pnpm test:e2e` (prints em `test-results/`: unconfigured, idle 1024/1920, drawer, adopted,
   providers 1024/1280/1920, catalogo-55 1024/1280).
3. Olhar os prints contra a Parte 6 e a lista anti-IA.
4. Corrigir e repetir. Prints não vão para o repositório.

## Idiomas (i18n)

- Inglês é o padrão; português do Brasil quando o Windows é do Brasil (região BR ou idioma pt). A pessoa troca em Ajustes → Idioma (Automático / English / Português), gravado em `data/idioma.json`.
- Todo texto de tela mora em `src/shared/i18n/messages/<área>.ts`, com `en` e `ptBR: typeof en` lado a lado. Texto com variável é função. Nada de texto solto em componente ou em `throw new Error`.
- Renderer: `const t = useT()`. Main: `t()` na hora de montar a mensagem (o idioma pode mudar com o app aberto).
- Datas, tamanhos e porcentagens saem de `src/shared/format.ts`, que já segue o idioma.
- No `providers.json`, `name`, `description` e `label` aceitam `{ "en": "...", "pt-BR": "..." }`.
- Textos em inglês costumam ser mais curtos; confira os dois idiomas no print antes de dar por pronto.
