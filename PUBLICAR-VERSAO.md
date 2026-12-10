# Publicar uma versão do Ignite (auto update)

O Ignite portable se atualiza sozinho pelas **releases do GitHub** de `glkmax/Ignite`
(constante `UPDATE_REPO` em `src/main/self-update/plan.ts`).

## Como funciona para o jogador

1. 8 s depois de abrir (e a cada 6 h com o launcher aberto) ele consulta as releases.
2. Achou uma versão **estável** (pre-release fica de fora) mais nova que a dele, com o arquivo
   `IgniteLauncher-<versão>-win-x64.zip`: baixa em `data\update\`, confere o SHA-256 (se a release
   tiver o `.sha256`) e extrai.
3. Aparece "O Ignite x.y.z está pronto" no topo, com **Reiniciar e atualizar**. Nos Ajustes há
   "Procurar atualização" e "Novidades" (abre a release).
4. Ao reiniciar (ou ao simplesmente fechar o launcher), um script do PowerShell espera o launcher
   sair, copia os arquivos novos por cima da pasta dele com o `robocopy` e, no "Reiniciar", abre a
   versão nova. A pasta `data\` (configurações, ports, saves, cache) não está no zip e fica como está.
   Arquivos que a versão nova não tem mais não são apagados.
5. Na abertura seguinte, os Ajustes mostram "Atualizado da x para a y". Se a cópia falhou (arquivo
   preso), aparece o erro e dá para tentar de novo.

Não atualiza: em `pnpm dev` (só no build), com o launcher numa pasta sem permissão de gravação
(avisa e manda baixar no GitHub), nem durante a instalação de um port ou os passos do jogo.

## Publicar

1. Suba a versão em `package.json` (`"version": "0.2.0"`). O launcher compara com o nome da tag.
2. Gere o zip e a soma:

   ```powershell
   pnpm release:win
   ```

   Saem `dist\IgniteLauncher-0.2.0-win-x64.zip` e `dist\IgniteLauncher-0.2.0-win-x64.zip.sha256`.
3. Crie a release com a tag **`v` + a versão** (`v0.2.0`), marcada como estável (não pre-release),
   e anexe **os dois arquivos**:

   ```powershell
   gh release create v0.2.0 dist\IgniteLauncher-0.2.0-win-x64.zip dist\IgniteLauncher-0.2.0-win-x64.zip.sha256 --repo glkmax/Ignite --title "Ignite 0.2.0" --notes "O que mudou..."
   ```

4. Em até 6 h (ou na próxima abertura) os launchers abertos baixam e oferecem a atualização.

Para testar antes com poucas pessoas, publique como **pre-release**: o auto update ignora, e quem
quiser baixa o zip na página da release.

## Requisitos

- O repositório (ou ao menos as releases) precisa ser **público**: sem login, o GitHub responde 404
  para repositório privado e o launcher mostra o erro nos Ajustes.
- O nome do zip precisa seguir `IgniteLauncher-*-win-x64.zip` (já é o `artifactName` do
  `electron-builder.yml`) e conter o `IgniteLauncher.exe` na raiz.
- Não mude o `executableName` (`IgniteLauncher`) nem o repositório sem uma versão de transição:
  launchers antigos procuram esse nome nesse lugar.
- O `install.json` local nunca vai no zip (filtro `!install.json` no `electron-builder.yml`).
