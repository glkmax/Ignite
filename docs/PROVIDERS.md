# Providers (ports) reference

A **provider** is a port that Ignite can install, update and launch. Every provider is one entry in
[`resources/providers/providers.json`](../resources/providers/providers.json) and points to a repository
whose **releases** are the port's versions.

Want to add one? See [CONTRIBUTING.md](../CONTRIBUTING.md): you can request it in an issue or open a pull request.

- [How Ignite uses a provider](#how-ignite-uses-a-provider)
- [Fields](#fields)
- [Localized text](#localized-text)
- [Actions: `setup`, `beforePlay`, `play`](#actions-setup-beforeplay-play)
- [Writing the scripts](#writing-the-scripts)
- [Examples](#examples)
- [Testing your provider](#testing-your-provider)
- [GitHub limits](#github-limits)

## How Ignite uses a provider

1. **Versions.** Ignite lists the repository's releases (GitHub, or a Gitea/Forgejo server) and shows each
   version with its changelog. Pre-releases appear when "Show pre-releases" is checked. A new version is
   announced, never installed on its own: the player clicks **Update**.
2. **Install.** It downloads the release file that matches `asset`, checks its SHA-256 when the release
   publishes one, extracts it into `<ports folder>\<id>` and runs the `setup` actions.
3. **Update.** The new version is extracted **over** the same folder. Files the player created stay, and
   anything listed in `preserve` is never overwritten. A full package also removes files the previous
   version brought and the new one doesn't.
4. **Play.** Ignite runs the `beforePlay` actions (and waits for them), then starts the `play` action and
   minimizes. Each `play` item becomes a button.
5. **Saves.** With `saves` set, the port gets a Saves tab, and Ignite backs up the saves before every
   update, rollback, removal or import.
6. **Graphics.** With `graphics` set, the port gets a Graphics tab with the options of its `settings.ini`,
   and takes part in the global graphics profile (see below).

The ports folder is asked on the first install (default: `ports` next to the launcher).

## Fields

| Field | Required | What it is |
|---|---|---|
| `id` | yes | Lowercase letters, numbers and hyphens. It becomes the folder name, so **never change it** once published. |
| `name` | yes | Name on screen. Plain text or [one per language](#localized-text). |
| `description` | no | One or two sentences. Plain text or one per language. |
| `repo` | yes | `"owner/name"` on GitHub, or the https address of a Gitea/Forgejo repository (`"https://git.example.com/owner/name"`; the releases page link also works). A **list** means fallbacks: `["owner/name", "https://git.example.com/owner/name"]`. The first one is the main repository; the next ones are used, in order, only when the previous one doesn't load or has no version with the port's file. Must be public. Files are only downloaded from the repository's own server. |
| `gpu` | no | `"nvidia"` or `"amd"`: the provider only shows on PCs with that graphics card (it stays visible if already installed). For testing, set `LAUNCHER_GPU=nvidia` in a dev build. |
| `devPick` | no | `true`: a "Dev's pick" badge (gold), the recommendation of Ignite's developer, for a port PortWatch doesn't track (there are no fps tests to compare). PortWatch's own "Recommended" badge keeps working beside it. |
| `portwatch` | no | The port's build id on [PortWatch](https://portwatch-vi.xyz/), as in its page address (`victory-bogdy`). Ignite finds the build by repository on its own; set this only when that fails, for example when the site hides the repository or still lists an old address. |
| `activity` | no | The same for [actiVIty](https://activity.wtf/): the build id from `activity.wtf/builds/<id>`. |
| `icon` | no | Path of an image in the repository (`.png`, `.jpg`, `.webp`, `.gif` or `.ico`; not `.svg`), shown as the port's icon in the list and the port page. Without it, the icon is the avatar of the repository's owner, on GitHub or on the Gitea/Forgejo server. Ignite tries the repositories in `repo` order (main first, then the fallbacks) and uses the first one that returns an image, only from that repository's own server. It keeps the image on disk and checks it again every 7 days; with no image anywhere, the port shows its initial. |
| `asset` | no | Release file for a **fresh install**. Wildcards `*` and `?`. Default `"*.zip"`. Accepts .zip, .7z and .tar.gz; any other file (for example a lone `MiniXS.exe`) is copied into the port folder as it is, under its release name. Packages for other systems (`linux`, `macos`, `mac`, `osx` or `darwin` as a separate word in the name) are always skipped unless the pattern asks for them. |
| `updateAsset` | no | Release file used when the port **is already installed** (for example a smaller `...-UPDATE.zip`). Without it, `asset` is used every time. |
| `preserve` | no | Files or folders an update never overwrites if they already exist (settings, saves, caches). Example: `["data", "options.ini"]`. |
| `saves` | no | The folder where the port really keeps its saves. Enables the Saves tab. Either inside the port folder (`"{port}/data/7952987A/saves"`) or, for a port that keeps them in AppData, its own folder there, at least two levels down (`"{localappdata}/victory/data/7952987A/saves"`). Use the folder the port uses on its own, so players find the saves they already have. |
| `graphics` | no | The port's `settings.ini` (the one the Larp family writes in `data\\<TitleId>\\`, next to the saves folder). Enables the Graphics tab and the global graphics profile. Same roots as `saves`, ending in an `.ini` file: `"{port}/data/7952987A/settings.ini"` or `"{localappdata}/victory/data/7952987A/settings.ini"`. |
| `optiscaler` | no | Folder of the port's executable, relative to the port folder (`"."` or `"bin"`). Shows an OptiScaler line on the port: Ignite downloads the latest release of [optiscaler/OptiScaler](https://github.com/optiscaler/OptiScaler), checks the SHA-256 GitHub lists for it, and puts the package there with `OptiScaler.dll` renamed to `dxgi.dll`. Updating keeps the player's `OptiScaler.ini`; removing deletes only the files Ignite put there. The executable must load `dxgi.dll` from its own folder. |
| `savesWith` | no | Folders next to the saves folder that belong to the save and travel with it in backups and imports. Folder names only. Example for MiniXS, which needs `saves\` and `storage\` together: `["storage"]`. If the source of an import doesn't have one of them, the port's own stays as it is. |
| `setup` | no | Action, or list of actions run in order, after every install and update. Each one must exit with code 0. |
| `beforePlay` | no | Action, or list, run and **waited for** before every Play (for example to point the port at the game folder). If one fails, the game doesn't start. |
| `play` | yes | Action that starts the game. A **list** makes one button per item, and each item needs a `label`. |

If the release file has a single folder at its root (common on GitHub), Ignite extracts what is inside it.

**Checksums.** If the release also publishes `<file>.sha256`, a `SHA256SUMS(.txt)` or other `sha256*.txt`
files (one per package, such as `sha256.txt` and `sha256-amd.txt`), Ignite verifies the download before
extracting, with the file that lists the downloaded package's name. Publishing one is strongly recommended.

## Localized text

Ignite runs in English, or in Brazilian Portuguese on Brazilian Windows (the player can change it in Settings).
`name`, `description` and action `label`s accept plain text, or an object with one text per language:

```json
"description": {
  "en": "Port for NVIDIA cards (Windows).",
  "pt-BR": "Port para placas NVIDIA (Windows)."
}
```

Only `en` and `pt-BR` are accepted. If the current language is missing, English is used.

## Actions: `setup`, `beforePlay`, `play`

An action runs one file, or (in `setup` and `beforePlay`) writes an `.ini` or `.json` file.

Short form, just the path:

```json
"play": "{port}/play.bat"
```

Full form:

```json
"play": {
  "run": "{port}/bin/start.ps1",
  "args": ["-GameDir", "{game}", "-Console", "series-x"],
  "cwd": "{port}",
  "console": false,
  "env": { "MY_PORT_MODE": "release" }
}
```

| Key | Where | What it does |
|---|---|---|
| `run` | all | File to run. `.exe` runs directly, `.bat`/`.cmd` through `cmd.exe`, `.ps1` through PowerShell with `-ExecutionPolicy Bypass`. |
| `args` | all | Arguments (a list; each item is passed as one argument, spaces are fine). |
| `cwd` | all | Working folder. Default: the folder of `run`. |
| `console` | all | `true` shows the console window (useful for a `.bat` that asks something). Default `false`. |
| `env` | all | Extra environment variables. |
| `label` | `play` | Button text, required when `play` is a list. Plain text or one per language. |
| `admin` | all | Asks for administrator rights (UAC prompt). Declining is an error unless `optional` is `true`. |
| `optional` | `setup`, `beforePlay` | If it fails or is declined, carry on. |
| `once` | `setup` | Runs only on the first install, not on updates. |
| `gpu` | `setup`, `beforePlay` | `"nvidia"` or `"amd"`: the step only runs on that graphics card. |
| `ini` + `set` | `setup`, `beforePlay` | Instead of `run`: writes `key = value` lines into a file, keeping comments and other keys. Creates the file if needed. Example: `{ "ini": "{port}/launcher.ini", "set": { "game_dir": "{game}" } }`. |
| `json` + `set` | `setup`, `beforePlay` | Like `ini`, for a JSON settings file. A key with dots goes inside nested objects (`"paths.gameDir"` → `{ "paths": { "gameDir": … } }`), creating them if needed; every other value in the file stays. Creates the file if needed; stops with an error if the file isn't valid JSON, instead of overwriting it. Example: `{ "json": "{port}\\launcher-config.json", "set": { "paths.gameDir": "{game}" } }`. |
| `unless` | with `ini`, `json` or `text` | File or folder path: the step is skipped while it exists. Suspect uses it so Ignite doesn't create its new data folder before its launcher has renamed the old one. |
| `clancy` | `play` | Clancy ports only: `"series-x"`, `"series-s"` or `"ini"`. Starts the game directly, the same way the Clancy launcher's PLAY does (reads `{port}/launcher.ini`, writes the game's settings, passes the same `CLANCY_*` variables). `run` defaults to `{port}/bin/clancy.exe`. |

In JSON, backslashes must be doubled (`"{port}\\play.bat"`). Forward slashes work everywhere and are easier: `"{port}/play.bat"`.

### Placeholders

Valid in `run`, `args`, `cwd`, `env`, `ini`/`json` and `set` values. An unknown placeholder is an error.

| Placeholder | Becomes |
|---|---|
| `{game}` | game folder |
| `{exe}` | full path of `game_scarlett_master.exe` |
| `{port}` | this provider's folder (`<ports folder>\<id>`) |
| `{ports}` | ports folder |
| `{appdata}` | `%APPDATA%` (`AppData\Roaming`) |
| `{localappdata}` | `%LOCALAPPDATA%` (`AppData\Local`) |

### Environment variables

Every action also gets:

| Variable | Value |
|---|---|
| `LAUNCHER_GAME_DIR` | game folder |
| `LAUNCHER_GAME_EXE` | full path of `game_scarlett_master.exe` |
| `LAUNCHER_PORT_DIR` | this provider's folder |
| `LAUNCHER_PORTS_DIR` | ports folder |
| `LAUNCHER_PORT_ID` | the provider `id` |
| `LAUNCHER_PORT_VERSION` | installed version (release tag) |

## Writing the scripts

The scripts usually ship **inside the port's release** (so they are versioned with the port) and are
referenced with `{port}/...`. Some rules make them work well with Ignite:

**`setup` and `beforePlay`** (Ignite waits for them)

- **Exit with code 0 on success** and non-zero on failure. Ignite shows the error and the log path.
- **Don't wait for input.** They run hidden by default: a `pause` or a prompt would hang forever. If a
  step really needs the player, set `"console": true`.
- **Be idempotent.** `setup` runs after every update and `beforePlay` before every Play. Running twice must be safe.
- **Be quick in `beforePlay`.** The player is waiting for the game to open.
- Their output (stdout and stderr) goes to `data\logs\provider-<id>.log` next to the launcher. Print
  what you do; it is the first thing to check when something fails.
- Need admin for one step only (registry, Defender exclusion, driver profile)? Put that step alone with
  `"admin": true` and usually `"optional": true, "once": true`, so declining the UAC prompt doesn't block the install.

**`play`** (Ignite does not wait)

- The process is started detached: closing Ignite doesn't close the game. Ignite minimizes right after
  it starts.
- Use `"console": true` if your script shows useful output, otherwise it runs hidden.
- Ignite can't see the game's errors. Write your own log file if you need one.

**Paths**

- Read the folders from the arguments (`{game}`, `{port}`) or from the `LAUNCHER_*` variables. Never
  hard-code a drive or user name.
- Quote paths in `.bat` files (`"%LAUNCHER_GAME_DIR%"`): game and ports folders often have spaces.
- In PowerShell, use `-LiteralPath` for paths that may contain `[` or `]`.

### PowerShell template (`setup` / `beforePlay`)

```powershell
param([Parameter(Mandatory)] [string]$GameDir)
$ErrorActionPreference = 'Stop'
try {
  $exe = Join-Path $GameDir 'game_scarlett_master.exe'
  if (-not (Test-Path -LiteralPath $exe)) { throw "Game not found in $GameDir" }
  # point the port at the game folder
  Set-Content -LiteralPath (Join-Path $env:LAUNCHER_PORT_DIR 'game-dir.txt') -Value $GameDir
  Write-Output "configured for $GameDir ($env:LAUNCHER_PORT_ID $env:LAUNCHER_PORT_VERSION)"
  exit 0
} catch {
  Write-Error $_
  exit 1
}
```

```json
"setup": { "run": "{port}/bin/configure.ps1", "args": ["-GameDir", "{game}"] }
```

### Batch template (`play`)

```bat
@echo off
setlocal
cd /d "%LAUNCHER_PORT_DIR%"
rem %1 = console model passed in "args"
"%LAUNCHER_PORT_DIR%\bin\port.exe" run "%LAUNCHER_GAME_EXE%" --console %1
```

```json
"play": [
  { "label": "Series X", "run": "{port}/play.cmd", "args": ["series-x"] },
  { "label": "Series S", "run": "{port}/play.cmd", "args": ["series-s"] }
]
```

### No script needed

- Pointing the port at the game folder: use an `ini` or `json` action.
- A port with its own launcher: point `play` at its exe (`"{port}/My Launcher.exe"`).

## Graphics: the tab and the global profile

Ignite has no list of graphics options of its own: each port's `settings.ini` says what it has. The
template the Larp family writes on the first start describes every option in comments, and Ignite reads
them:

```ini
[picture]

; Upscaler. What answers the title's upscaler.
; Values: default, off, dlss, fsr, xess. Takes effect at once.
upscaler = default
```

So one port can offer XeSS and another DittoSR, or frame generation up to 4x or up to 6x, and Ignite
follows each one.

**Clancy** writes its `settings.ini` as bare `key = value` lines (the descriptions live in its exe), so
Ignite carries Clancy's option table as a catalog: `src/main/providers/catalogs/clancy.json`, made from the
`SETTINGS` table of `crates/clancy-game/src/settings.rs` in ka1qux/clancy-larp. It is used only for a port
that plays as Clancy, and only for keys the file has but does not describe; the file's own description wins.
When Clancy changes its table, run `node scripts/port-graphics.mjs clancy` (it fetches the file with `gh`; or
pass a local `settings.rs` after the port name) and commit the new JSON.

**VODKA**'s own launcher writes to `settings.ini` only the options that left their default, also as bare
`key = value` lines. Ignite carries its table too (`catalogs/vodka.json`, from
`crates/larp-game/src/settings.rs` in skuza-oss/vodka, `node scripts/port-graphics.mjs vodka`) and shows every
option in it, the missing ones at the port's default. Changing one that is not in the file adds the line at the
end of its section (`[picture]` or `[untested]`), as VODKA's launcher does. The resolution is left out: VODKA's
launcher gives it at start, from its own config. **Tequila** and **VODKA Continued** are VODKA forks and work the
same way, each with its own table (`catalogs/tequila.json` and `catalogs/vodka-continued.json`, same script).

The options Clancy's Play writes from its own `launcher.ini` on every start (language, resolution, frame
rate, upscaler and its mode and sharpening, frame generation and generator, exposure, texture detail and
upgrades, first person, V-Sync) show the value the game will use, worked out the way the Play does (XeSS
frame generation goes by `CLANCY_XESS_FG`, not the file). Changing one in the tab, or applying a profile,
changes the matching choice in `launcher.ini` (`upscaler = dlss quality`, `frame_generation = xess 2x`...),
so Series X, Series S and Clancy's own launcher all use it. Frame generation is one list there, as in Clancy's launcher (FSR 2x, MVFG up to 4x, DLSS on NVIDIA with 3x and 4x on RTX 50 only, Intel XeSS with 3x and 4x on Intel cards only); a profile still carries it as generator and factor, so it moves to other ports. One that is not in use (the upscaler mode with
the upscaler off) has no control; with Clancy's ultra quality on, its quality options are set to ultra on
every Play and are shown only.

Ignite's Series X / Series S buttons run a port of Clancy's Play (`src/main/providers/clancy.ts`, from
`apps/clancy-launcher/src/play.rs` of v1.7.5). When Clancy changes its Play, port the new tag's `play.rs` and
`settings.rs` (DEFAULTS) there.

- **Graphics tab.** Lists the `[picture]` options (and, folded, the `[untested]` ones) with the values the
  port lists. A change rewrites only that line, keeping every comment, like the port's F10 menu.
- **Global profile.** "Save as profile" keeps one port's options in Ignite. "Apply profile" puts them on
  another port: only the options it has, with values it accepts. The rest is listed as left out, with the
  reason. "Apply the profile to every port before playing" does it on every Play.
- **Never copied:** the `[layer]` section and anything about this machine (keys with `dir`, `path`,
  `folder`, `dll`, `device`, the memory budgets, path values), as in the Larp's own settings export.
- The file appears after the port runs once. An option the file doesn't describe (no `Values:` comment)
  is left alone.
- Clancy's Play writes some of these options from its own `launcher.ini`: Ignite applies the profile after
  that, right before starting the game.

## Examples

Minimal provider:

```json
{
  "id": "my-port",
  "name": "My Port",
  "repo": "me/my-port",
  "asset": "MyPort-*.zip",
  "play": "{port}/MyPort.exe"
}
```

A full one, with fallback repository, separate update package, kept files, saves, setup steps and two play buttons:

```json
{
  "id": "larp-nvidia",
  "name": "Larp (NVIDIA)",
  "description": { "en": "LarpCity port for NVIDIA cards.", "pt-BR": "Port do LarpCity para placas NVIDIA." },
  "repo": ["larpcity/larp", "https://git.gtahub.st/gamingwithhomie69/larpcity"],
  "gpu": "nvidia",
  "asset": "larp-*-windows-FULL.zip",
  "updateAsset": "larp-*-windows-UPDATE.zip",
  "preserve": ["data", "options.ini", "controls.ini", "cache", "mods"],
  "saves": "{port}/data/7952987A/saves",
  "graphics": "{port}/data/7952987A/settings.ini",
  "setup": [
    { "run": "{port}/bin/configure.ps1", "args": ["-GameDir", "{game}"] },
    { "run": "{port}/bin/larp.exe", "args": ["nv-profile", "--mb", "2048"], "admin": true, "optional": true, "once": true }
  ],
  "beforePlay": { "run": "{port}/bin/configure.ps1", "args": ["-GameDir", "{game}"] },
  "play": [
    { "label": "Series X", "run": "{port}/series-x.cmd", "console": true },
    { "label": "Series S", "run": "{port}/series-s.cmd", "console": true }
  ]
}
```

The live file, [`resources/providers/providers.json`](../resources/providers/providers.json), has more.

## Testing your provider

**With the portable build** (no development setup): open `resources\providers\providers.json` inside
the Ignite folder, add your entry and save. Ignite reloads it right away, even while open. A mistake shows
as an error at the top with the exact field.

**With the source:**

```powershell
pnpm install
pnpm test   # parses the real providers.json: any error fails here
pnpm dev    # opens Ignite with your change
```

Then install your port, update it (pick an older version, then the newest), play every button and
remove it. Check `data\logs\provider-<id>.log` for the setup output.

Players get a merged provider with the next Ignite release (Ignite updates itself).

## GitHub limits

Without a login, GitHub allows 60 requests per hour per computer. Ignite checks on open, every 6 hours and on
**Check**, and caches answers (an unchanged answer doesn't count). Private repositories don't work.
