# Contributing

Thanks for helping! The most common contribution is a new **provider** (a port that Ignite can install
and launch). There are two ways to add one.

## Option 1: request a provider (issue)

No code needed. [Open a provider request](https://github.com/glkmax/Ignite/issues/new?template=provider-request.yml) and fill in:

- the repository with the port's releases (GitHub, or a Gitea/Forgejo server), which must be public;
- which release file to download (and the update package, if the port has one);
- how to start it (an exe, a script, its own launcher) and any first-time steps (admin, settings);
- which graphics cards it works on, and where it keeps saves and settings.

A maintainer writes the entry, tests it and links the pull request to your issue.

## Option 2: add it yourself (pull request)

1. Fork this repository and create a branch, for example `provider/my-port`.
2. Add your entry to [`resources/providers/providers.json`](resources/providers/providers.json). Every
   field, action and placeholder is explained in [docs/PROVIDERS.md](docs/PROVIDERS.md), including how to
   write the `setup`, `beforePlay` and `play` scripts.
3. Test it (see [Testing your provider](docs/PROVIDERS.md#testing-your-provider)):
   - `pnpm test` passes (it parses the real `providers.json`);
   - install, update, play every button and remove it in Ignite.
4. Open a pull request. The template has a short checklist.

### Rules for providers

- **Public releases only.** Ignite reads the repository's releases without a login and downloads only from
  that repository's server.
- **Scripts live in the port's release**, not in this repository. `providers.json` only says what to run.
- **Keep the `id` forever.** It is the folder name on players' PCs.
- **Ask for admin only when needed**, in a step of its own, `optional` when the port works without it.
- **No hidden downloads.** Scripts must not fetch and run code from elsewhere.
- **Publish a checksum** (`<file>.sha256` or `SHA256SUMS.txt`) with each release when you can: Ignite
  verifies it before extracting.
- Give `description` (and `label`s) in English, and in Brazilian Portuguese if you can (`{"en": …, "pt-BR": …}`).

Merged providers reach players with the next Ignite release: Ignite updates itself.

## Other changes

Bug reports and pull requests for the launcher itself are welcome. Before opening a pull request:

```powershell
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
```

Commit messages are in English. UI text lives in `src/shared/i18n/messages/` and needs both `en` and `ptBR`.
