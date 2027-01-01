---
name: Ignite (launcher), preto e roxo
colors:
  bg: "#000000"
  surface: "#130e1c"
  surface-2: "#221934"
  surface-3: "#30234a"
  text: "#f5f2fa"
  text-2: "#d5cee0"
  text-3: "#a8a1b5"
  accent: "#8a46ff"
  link: "#b794ff"
  line: "#3a2f50"
---

# Design System: Ignite

Visual escolhido pelo dono do projeto em dezembro de 2026 (proposta "F · Lista"): minimalista, duas cores,
simples de usar. Tokens em `src/renderer/src/styles/tokens.css`, estilo em `app.css`, componentes em
`src/renderer/src/components/`.

## 1. A ideia

Preto no fundo, roxo na ação. O que dá cor à tela são os **ícones dos ports**: por isso eles são grandes e nada
em volta compete com eles. A assinatura do Ignite é o **VI**, que enche de roxo conforme o jogo baixa.
Só tema escuro, por decisão. Janela de 1024×600 a 1920×1080.

## 2. Cores

- **Duas cores.** Roxo (`--accent`) quer dizer "esta é a ação" ou "até aqui já foi". Texto roxo claro (`--link`)
  é link, botão de texto que leva a outro lugar ou "tem versão nova". Fora disso, preto, os degraus de
  superfície e texto claro.
- **O que está neste PC é roxo cheio:** o visto no ícone do port instalado e os selos "instalada" e "atuais".
  Versão nova é roxo claro, com a seta na linha do port. O que não está instalado fica em cinza.
- **Erro e confirmação não têm cor própria**, se dizem com palavras. Nada de vermelho, verde ou
  dourado. O botão que espera o segundo clique inverte (fundo claro, texto preto).
- **Um botão roxo por tela** (`.cta`). A escolha de "Abrir com" também é roxa, porque diz o que o Jogar vai abrir. Os outros usam `--surface-2` ou só texto.
- Texto com pelo menos 4,5:1 sobre qualquer superfície. Foco: contorno claro de 2px.
- Sem borda, brilho, vidro, degradê ou sombra: o que separa é o degrau de superfície.

## 3. Tipografia

Onest quando existir no PC; senão, a Segoe UI do Windows. Frases em caixa normal, nunca tudo em maiúsculas.
Nome do port 38px, título de tela 40px, porcentagem 80px, título de card 17px, texto 15px, apoio 14px (mínimo 13).
Número que muda a cada segundo passa pelo `Tabular` (cada dígito numa célula), para o texto não tremer.

## 4. Formas

Card 18px, botão principal 16px, botão e campo 12px, ícone de port 22% do lado. Alvos de 44px (mínimo 40);
botão principal 60px. Card dentro de card não existe.

## 5. Telas

- **Baixar o jogo** (`DownloadView`): antes, a pasta e o que o jogo ocupa do disco. Durante, o VI enchendo, a
  porcentagem, a barra, a velocidade do último minuto (com o limite ao lado) e os passos até poder jogar.
  Embaixo, a pessoa escolhe o port, que instala sozinho no fim (`provider:queue`). A ação fica sempre no mesmo
  lugar, à direita. Verificar e reparar usam a mesma tela, sem a escolha de port.
- **Ports** (`ProvidersPanel`): lista de 288px com todos os ícones (instalados primeiro) e a página do port.
  A página tem ícone, nome, descrição curta e **um** botão: Jogar, Instalar ou o andamento, que enche o próprio
  botão. "Atualizar para vX" fica embaixo e nunca acontece sem clique. Port com mais de uma forma de abrir, ou
  que abre no launcher dele, ganha "Abrir com" ao lado das abas; a escolha fica guardada.
- **Abas do port:** Visão geral (como ele roda neste PC, o que mudou, saves e gráficos em resumo, links),
  Versões (lista e notas da escolhida), Saves, Gráficos. A aba vale para todos os ports. A página rola inteira.
- **Servidores** (`ServersPanel`): a mesma lista e a mesma página dos ports, com os servidores públicos do
  FasterMP, VI:MP, LeonidaMP e AmericasM juntos; o seletor abaixo dos filtros mostra um só. Troca-se de tela na
  barra de título (`.screens`), que só oferece a escolha com o jogo pronto. O botão roxo é Entrar ou, sem o programa
  do multiplayer neste PC, Obter (abre o site). As listas só são lidas ao abrir a tela ou atualizar.
- **Avisos** (`.notices`): faixas no alto, uma por assunto, com a ação à direita.
- **Ajustes:** gaveta de 420px à direita. Esc fecha.

## 6. Regras de comportamento

- Ao abrir, só os instalados e o escolhido são consultados (o GitHub sem login permite 60 por hora).
- Apagar ou substituir pede segundo clique, sem janela de confirmação. Trazer, atualizar, voltar versão e remover
  guardam uma cópia dos saves antes.
- Dado que não existe não aparece, ou aparece como "—". Nunca inventar número, arte ou selo.
- Ícones só `lucide-react`, traço 2 (1,75 na barra de título). O ícone de cada port é a imagem do repositório
  dele; sem imagem, a inicial do nome.
- Movimento de 150 a 260ms, e nenhum com `prefers-reduced-motion`.
- Nomes, classes e comentários novos em inglês. As classes antigas em português ficam até alguém mexer nelas.

## 7. Conferir uma mudança visual

1. Rodar só o teste de tela afetado (`npx playwright test launch.spec.ts`). Os prints vão para `test-results/`.
2. Olhar em 1024×600 e 1280×720: nada cortado, nada menor que 40px, um botão roxo só.

## Idiomas (i18n)

- Inglês é o padrão; português do Brasil quando o Windows é do Brasil (região BR ou idioma pt). A pessoa troca em Ajustes → Idioma (Automático / English / Português), gravado em `data/idioma.json`.
- Todo texto de tela mora em `src/shared/i18n/messages/<área>.ts`, com `en` e `ptBR: typeof en` lado a lado. Texto com variável é função. Nada de texto solto em componente ou em `throw new Error`.
- Renderer: `const t = useT()`. Main: `t()` na hora de montar a mensagem (o idioma pode mudar com o app aberto).
- Datas, tamanhos e porcentagens saem de `src/shared/format.ts`, que já segue o idioma.
- No `providers.json`, `name`, `description` e `label` aceitam `{ "en": "...", "pt-BR": "..." }`.
- Textos em inglês costumam ser mais curtos; confira os dois idiomas no print antes de dar por pronto.
