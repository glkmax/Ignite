<p align="center">
  <img src="docs/header.webp" alt="Ignite" width="360">
</p>

# Ignite

A portable Windows launcher that installs the game, manages its PC ports and keeps itself up to date.

**Website:** [ignite-pc.vercel.app](https://ignite-pc.vercel.app/)

<h2 align="center">☕ <a href="https://buymeacoffee.com/ignite.vi">BUY ME A COFFEE</a></h2>

<p align="center">
  You can buy me a coffee to support and develop Ignite.<br>
  Remember, Ignite is free and will always remain free!
</p>

> **Ignite does not host, store or share any game files.** Not in this repository, not in its releases,
> not on any server of ours. Ignite is only an indexer and a download automator: it lists what's available
> and automates the download and installation steps on the user's own PC, from sources the user provides.
> What is downloaded, from where, and whether the user has the right to do so is entirely the user's own
> responsibility and risk.

![Ignite: ports catalog with the port recommended for this PC, its PortWatch stats and versions](docs/screenshots/ports.jpg)

[**Website**](https://ignite-pc.vercel.app/) ·
[**Download the latest release**](https://github.com/glkmax/Ignite/releases/latest) ·
[Add a provider](CONTRIBUTING.md) ·
[Provider reference](docs/PROVIDERS.md) ·
[Buy me a coffee](https://buymeacoffee.com/ignite.vi)

## Features

- **Game install.** Downloads the game with [aria2](https://aria2.github.io/), with pause, resume, a
  speed limit and a free-space check, then runs the post-download steps (extra downloads, extract, move,
  clean up). Public trackers are added on their own, so downloads find peers in seconds.
  Already have the game? Point Ignite at the folder: with the game there, it goes straight to playing;
  without it, Ignite skips the game download and only fetches what's missing.
- **Ports catalog.** Every port (provider) comes from the releases of a GitHub or Gitea/Forgejo
  repository: versions with their changelogs, pre-releases, one-click install, update and rollback,
  SHA-256 checks and fallback repositories. The catalog only lists the ports made for your graphics card
  (NVIDIA or AMD), plus any you already installed.
- **Recommended port and PortWatch stats.** For each port that [PortWatch](https://portwatch-vi.xyz/)
  tracks, Ignite shows its progress in the race and the average fps that PortWatch Lab testers got with
  your graphics card (and your processor and RAM, when there are enough tests), with and without ray tracing.
  The port with the best average fps on your card (ray tracing off, at least 2 tests) is tagged
  **Recommended**; with no fps data yet, the one furthest along in the race is.
- **Pick a port while the game downloads.** It installs by itself as soon as the game is ready.
- **Several ways to play.** Choose how each port opens (its own launcher, Series X, Series S) and Ignite
  remembers it, with setup steps that run before each play.
- **Saves.** Back up, restore and bring saves from another port or folder. Ignite backs them up on its
  own before every update, rollback or removal.
- **Graphics profile.** A Graphics tab with each port's own options and values, read from its
  `settings.ini`. Save one port's settings as a profile and apply it to the others: each port gets only
  the options it has, with values it accepts (XeSS on one, DittoSR on another), and Ignite lists what was
  left out. It can also apply the profile to every port before playing.
- **Servers.** Lists the public servers of [FasterMP](https://fastermp.app), [VI:MP](https://vimp.app),
  [LeonidaMP](https://leonidamp.org) and [AmericasM](https://americasm.tech), and opens the multiplayer on the one
  you pick (LeonidaMP only opens its launcher, where you pick the server). Each is a separate program that Ignite
  doesn't download or install: without it, the button opens its website. The lists are only read, from those four
  sites, when you open the screen.
- **Self-update.** Ignite checks its own releases when it opens and updates itself on the spot,
  keeping your settings, ports and saves. If you're in the middle of something, it waits for a restart.
- **English and Brazilian Portuguese**, following Windows (changeable in Settings).

| Install the game | Saves |
|---|---|
| ![Download screen: progress, speed, steps left and a port to install at the end](docs/screenshots/install.jpg) | ![Saves tab of a port](docs/screenshots/saves.jpg) |

![Settings: install and ports folders, download speed limit, language and updates](docs/screenshots/settings.jpg)

## Available ports

| Port | Graphics cards | What it is | Source |
|---|---|---|---|
| **Larp** | NVIDIA, AMD (one entry each) | The LarpCity port. Series X or Series S. | [larpcity/larp](https://github.com/larpcity/larp), with git.larpcity.xyz as fallback |
| **LarpCity Neo** | NVIDIA, AMD (one entry each) | Experimental C++ edition of LarpCity, for testers. Its own folder, cache and saves, apart from Larp. | [larpcity/larpcity-neo](https://github.com/larpcity/larpcity-neo), with git.larpcity.xyz as fallback |
| **Clancy** | NVIDIA and AMD | Port with its own launcher (graphics, controls and game folder are set there). | [ka1qux/clancy-larp](https://github.com/ka1qux/clancy-larp) |
| **VODKA** | NVIDIA RTX | Larp fork by skuza tuned for frame rate and VRAM, with its own launcher. Discontinued: see VODKA Continued. | [skuza-oss/vodka](https://github.com/skuza-oss/vodka) |
| **MiniXS** | NVIDIA and AMD | Larp-based runtime by Androtim tuned for low RAM and VRAM use. Settings in the in-game F1 and F10 menus. | [Androtim/MiniXS](https://github.com/Androtim/MiniXS) |
| **MotherCore** | NVIDIA RTX 20+, AMD RX 6000+, Intel Arc | Native runtime by motherforge with full DXIL translation and hardware ray tracing, with its own launcher (it downloads the DirectX Agility SDK the first time it opens). | [motherforge/mothercore](https://github.com/motherforge/mothercore) |
| **VIctory Bogdy** | AMD (NVIDIA experimental) | AMD-first port by ByBogdy with XeSS, FSR and optional DLSS, run from its own launcher (the V2 runtime is installed from the launcher's Versions page). Needs a CPU with AVX2, BMI2 and FMA. | ByBogdy/victory-bogdy (GTAHub) |
| **Larp More Better** | NVIDIA and AMD | Larp-based runtime with its own desktop launcher and PS5 Pro, Series X and Series S profiles; DLSS and frame generation on NVIDIA. Needs a CPU with AVX2. | [larp-more-better/larp-more-better](https://github.com/larp-more-better/larp-more-better) |
| **Darner** | NVIDIA GTX 16 / RTX, AMD RX 6000+, Intel Arc | Single-program port by TrustNo1 with DLSS, FSR, XeSS frame generation and ray tracing, set in the in-game F1 menu. Series X or Series S. | TrustNo1/Darner (GTAHub) |
| **Tequila** | NVIDIA RTX | VODKA-based port by recompdev focused on picture quality and steady frame pacing, with its own launcher. | [recompdev/tequila](https://github.com/recompdev/tequila) |
| **VODKA Continued** | NVIDIA RTX (AMD RX 6000+ experimental) | Carries on from the last VODKA, which was discontinued, with lower memory use and a new launcher. Same saves as VODKA. | ClemEsBot1/vodka-continued (GTAHub), with codefloe.com as fallback |
| **Suspect** | NVIDIA GTX 16 / RTX, AMD RX 6000+, Intel Arc | Launcher by DKSus17 with two engines, installed from its Library → Versions page: Suspect Native (any of these cards, based on Darner) and Suspect Classic (NVIDIA only). | [DKSus17/Suspect](https://github.com/DKSus17/Suspect) |

Missing one? [Request it](https://github.com/glkmax/Ignite/issues/new?template=provider-request.yml) or
[add it yourself](CONTRIBUTING.md).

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

As soon as it opens (and every 6 hours after that), Ignite checks this repository's releases. When there's
a newer **stable** release with `IgniteLauncher-*-win-x64.zip`, it downloads it to `data\update`, checks
its SHA-256 and extracts it. On startup it then restarts on its own into the new version, unless the game
is downloading or installing, a port is installing, or the window is minimized (you're playing): then it
shows **Restart to update** and applies the update when you restart or close Ignite. A small PowerShell
script waits for Ignite to exit, copies the new files over its folder and opens the new version.
If GitHub refuses the check (60 requests per hour per computer without a login), Ignite finds the newest
release from its page instead, and otherwise tries again when the limit resets.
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

## Disclaimer

See the notice at the top: Ignite hosts no game files, and downloads are the user's own responsibility and risk.

Ports belong to their authors and are downloaded straight from their own repositories; Ignite doesn't
host or change them.

Ignite is an unofficial fan project. It is not affiliated with or endorsed by Rockstar Games or Take-Two
Interactive. Grand Theft Auto and related names, logos and artwork are trademarks of their owners.

<p align="center">
  <img src="https://hits.sh/github.com/glkmax/Ignite.svg?label=views&color=f84fa3" alt="Views">
</p>
