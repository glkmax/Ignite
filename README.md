# Ignite

A portable Windows launcher that installs the game, manages its PC ports and keeps itself up to date.

> **Ignite does not host, store or share any game files.** Not in this repository, not in its releases,
> not on any server of ours. Ignite is only an indexer and a download automator: it lists what's available
> and automates the download and installation steps on the user's own PC, from sources the user provides.
> What is downloaded, from where, and whether the user has the right to do so is entirely the user's own
> responsibility and risk.

![Ignite: ports catalog with versions, changelog and play buttons](docs/screenshots/ports.jpg)

[**Download the latest release**](https://github.com/glkmax/Ignite/releases/latest) ·
[Add a provider](CONTRIBUTING.md) ·
[Provider reference](docs/PROVIDERS.md) ·
[Buy me a coffee](https://buymeacoffee.com/ignite.vi)

## Features

- **Game install.** Downloads the game with [aria2](https://aria2.github.io/), with pause, resume, a
  speed limit and a free-space check, then runs the post-download steps (extract, move, clean up).
  Already have the game? Point Ignite at the folder and skip the download.
- **Ports catalog.** Every port (provider) comes from the releases of a GitHub or Gitea/Forgejo
  repository: versions with their changelogs, pre-releases, one-click install, update and rollback,
  SHA-256 checks and fallback repositories.
- **PortWatch stats.** For each port that [PortWatch](https://portwatch-vi.xyz/) tracks, Ignite shows
  its progress in the race, the average fps that PortWatch Lab testers got with your graphics card (and
  your processor, when there are enough tests), and tags the port recommended for your PC.
- **Several ways to play.** One button per way to start a port (for example Series X and Series S),
  with setup steps that run before each play.
- **Saves.** Back up, restore and bring saves from another port or folder. Ignite backs them up on its
  own before every update, rollback or removal.
- **Self-update.** Ignite checks its own releases, downloads the new version in the background and
  installs it when you restart, keeping your settings, ports and saves.
- **English and Brazilian Portuguese**, following Windows (changeable in Settings).

| Install the game | Saves |
|---|---|
| ![Install screen with download stats](docs/screenshots/install.jpg) | ![Saves tab of a port](docs/screenshots/saves.jpg) |

![Settings: install and ports folders, download speed limit, language and updates](docs/screenshots/settings.jpg)

## Install

1. Download `IgniteLauncher-<version>-win-x64.zip` from the [latest release](https://github.com/glkmax/Ignite/releases/latest).
2. Extract it into a folder you can write to (for example `D:\Games\Ignite`), not `Program Files`.
3. Run `IgniteLauncher.exe`. Windows SmartScreen may warn the first time because the exe isn't signed:
   **More info → Run anyway**.

Everything Ignite saves (settings, download state, saves backups, logs) stays in the `data` folder next to
the exe. Moving the folder moves everything; deleting it resets Ignite.

## How it works

### Game

Ignite reads an install plan from `resources\game\install.json`: a list of steps run in order. The first
step downloads the game with aria2 into the folder the player picks; the next ones download extra files,
extract archives, move or delete files. Finished steps are recorded, so **Try again** resumes where it
stopped. The plan isn't part of this repository or of the releases: each user supplies their own. Its
format is in [`resources/game/README.md`](resources/game/README.md) ([Português](resources/game/LEIA-ME.md)).

Downloads keep going in the background with the window minimized, show progress on the taskbar and stop
the PC from sleeping. aria2 runs as a separate process (`resources\bin\aria2c.exe`) and doesn't seed.

### Ports (providers)

Once the game is ready, Ignite becomes a ports catalog. Each port is an entry in
[`resources/providers/providers.json`](resources/providers/providers.json):

```json
{
  "id": "my-port",
  "name": "My Port",
  "repo": "me/my-port",
  "asset": "MyPort-*.zip",
  "setup": { "run": "{port}/bin/configure.ps1", "args": ["-GameDir", "{game}"] },
  "play": [
    { "label": "Series X", "run": "{port}/play.cmd", "args": ["series-x"] },
    { "label": "Series S", "run": "{port}/play.cmd", "args": ["series-s"] }
  ]
}
```

Ignite lists the repository's releases and installs the chosen one into `<ports folder>\<id>`, then runs
`setup`. Updates are extracted over the same folder, keeping the player's files. **Play** runs `beforePlay`,
starts the chosen `play` action and minimizes. Releases are checked on open, every 6 hours and on
**Check**; new versions are announced, never installed without a click.

The full reference, including how to write the setup and play scripts, is in [docs/PROVIDERS.md](docs/PROVIDERS.md).

### Self-update

About 8 seconds after opening (and every 6 hours), Ignite checks this repository's releases. When there's
a newer **stable** release with `IgniteLauncher-*-win-x64.zip`, it downloads it to `data\update`, checks
its SHA-256, extracts it and shows **Restart to update**. On restart (or a normal close), a small
PowerShell script waits for Ignite to exit, copies the new files over its folder and opens the new version.
The `data` folder isn't in the package, so nothing of yours is touched. How to publish a version:
[PUBLICAR-VERSAO.md](PUBLICAR-VERSAO.md).

## Add a provider

Two ways, both described in [CONTRIBUTING.md](CONTRIBUTING.md):

- **Request it:** [open a provider request](https://github.com/glkmax/Ignite/issues/new?template=provider-request.yml)
  with the repository, the release file and how to start the port.
- **Write it:** add the entry to `providers.json` and open a pull request.

## Development

Requirements: Windows 10 or 11, Node.js 22+ and [pnpm](https://pnpm.io/).

```powershell
pnpm install
pnpm dev          # run with hot reload
pnpm test         # unit tests (Vitest)
pnpm test:e2e     # end-to-end tests (Playwright + Electron)
pnpm build:dir    # portable folder in dist\win-unpacked
pnpm release:win  # release zip + .sha256 in dist\
```

Built with Electron, electron-vite, React, TypeScript and Zustand.

```
src/main        main process: game download, providers, self-update, IPC
src/preload     the bridge the window can call (typed channels only)
src/renderer    React UI
src/shared      types and texts (i18n) shared by both sides
resources       aria2, providers.json and the game install plan
```

<h2 align="center">☕ <a href="https://buymeacoffee.com/ignite.vi">BUY ME A COFFEE</a></h2>

<p align="center">
  You can buy me a coffee to support and develop Ignite.<br>
  Remember, Ignite is free and will always remain free!
</p>

## Disclaimer

See the notice at the top: Ignite hosts no game files, and downloads are the user's own responsibility and risk.

Ports belong to their authors and are downloaded straight from their own repositories; Ignite doesn't
host or change them.

Ignite is an unofficial fan project. It is not affiliated with or endorsed by Rockstar Games or Take-Two
Interactive. Grand Theft Auto and related names, logos and artwork are trademarks of their owners.
