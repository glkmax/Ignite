# Providers (ports)

> Português: [LEIA-ME.md](LEIA-ME.md). Full reference, including how to write the scripts: [docs/PROVIDERS.md](../../docs/PROVIDERS.md). How to contribute a provider (issue or PR): [CONTRIBUTING.md](../../CONTRIBUTING.md).

Each provider is a GitHub repository. Its versions are its **releases**. The launcher:

- lists the releases and says when a new version is out (it never updates on its own: the player clicks Update);
- with "Show pre-releases" ticked, pre-releases show up too and can be installed;
- installs by downloading the release file, extracting it into `<ports folder>\<id>` and running `setup` (if any);
- on update, extracts the new version **over** the folder: files the player created (settings, saves) stay;
- Play runs the chosen provider's `play`.

The ports folder is asked for on the first Install (default: `ports` next to the launcher) and can be changed
in Settings while no provider is installed.

This file (`providers.json`) lives in `resources\providers` inside the installed launcher's folder.
You can edit it with the launcher open: it reloads on its own.

## Fields

| Field | Required | What it is |
|---|---|---|
| `id` | yes | identifier: lowercase letters, digits and hyphens. Becomes the subfolder name. Don't change it once published. |
| `name` | yes | name on screen. Plain text or one per language (see [Text per language](#text-per-language)) |
| `description` | no | one or two sentences. Plain text or one per language |
| `repo` | yes | `"owner/repository"` for GitHub, or the https address of the repository on a Gitea/Forgejo server (e.g. `"https://git.gtahub.st/gamingwithhomie69/larpcity"`; you can paste the releases page link). Also takes a list: `["larpcity/larp", "https://git.gtahub.st/gamingwithhomie69/larpcity"]` = the first is the main one and the others are fallbacks, in order; a fallback is only used when the one before it doesn't load or has no version with the port's file, and every check tries the main one first again. Public repository. Only downloads from the repository's own server. If the release publishes `SHA256SUMS.txt`, `<file>.sha256` or other `sha256*.txt` files (one per package, e.g. `sha256.txt` and `sha256-amd.txt`), the launcher checks the downloaded file before extracting |
| `gpu` | no | `"nvidia"` or `"amd"`: the provider only shows up on PCs with that graphics card (it keeps showing if already installed) |
| `asset` | no | release file for the **first** install; wildcards `*` and `?`. Default `"*.zip"`. When more than one file matches, the shortest name wins (the full package; variants add to the name): `"LarpMoreBetter-*.zip"` picks `LarpMoreBetter-0.8.1.zip`, not `LarpMoreBetter-0.8.1-dropin-from-0.8.0.zip`. Accepts .zip, .7z and .tar.gz; any other file (e.g. a lone `MiniXS.exe`) is copied into the port folder as it is, under its release name. Packages for another system (`linux`, `macos`, `mac`, `osx` or `darwin` in the name, between `-`, `_` or `.`) never get in unless the wildcard asks for them: `"Clancy-*.zip"` skips `Clancy-1.7.0-linux.zip`, and a release that only has that one doesn't even show up in the list |
| `updateAsset` | no | file used when the provider **is already installed** (e.g. the `...-UPDATE.zip`). Without it, `asset` is always used |
| `preserve` | no | list of files/folders an update never overwrites if they already exist (saves, settings). E.g. `["data", "options.ini"]` |
| `saves` | no | folder where the port really keeps its saves: inside the port folder (`"{port}/data/7952987A/saves"`) or, if the port keeps them in AppData, its own folder there, at least two levels down (`"{localappdata}/victory/data/7952987A/saves"`). Use the same one the port uses on its own, so the player finds the saves they already have. Turns on the port's **Saves** tab: open the folder, back up, import saves from another port or from a backup. The launcher backs up on its own before updating, rolling back, removing or importing saves. E.g. `"{port}/data/7952987A/saves"` |
| `savesWith` | no | folders next to the saves folder that belong to the save and go along in backups and imports. Folder names only. E.g. MiniXS, which needs `saves\` and `storage\` together: `["storage"]`. If the source doesn't have one of them, the port's own stays as it is |
| `setup` | no | action (or list, in order) run after each install/update; has to end with exit code 0 |
| `beforePlay` | no | action (or list) run and finished **before each Play**, e.g. to point the port at the game folder again. If it fails, the game doesn't start |
| `play` | yes | action that starts the game. With a **list**, each item becomes a button (each one needs a `label`) |

If the release file has a single folder at its root (common on GitHub), the launcher goes into it when extracting.

## Text per language

The launcher opens in English, or in Portuguese on Brazilian Windows (the player can change it in Settings). The
text shown on screen (`name`, `description` and the actions' `label`) takes plain text, the same for everyone, or an
object with one text per language:

```json
"description": {
  "en": "LarpCity port for NVIDIA cards (Windows).",
  "pt-BR": "Port do LarpCity para placas NVIDIA (Windows)."
}
```

| Key | Language |
|---|---|
| `en` | English |
| `pt-BR` | Brazilian Portuguese |

The text for the current language is used; if it's missing, the English one; if English is missing too, the first in the list.
Only these two keys are accepted, and no text can be empty. Changing the language in Settings changes the text right away.

## Actions (`setup`, `play`)

In JSON the backslash is doubled: write `\\` in paths (or use `/`, which Windows also accepts).

Short form: just the path, `"play": "{port}\\play.bat"`. Full form:

```json
"play": {
  "run": "{port}\\play.bat",
  "args": ["{game}", "--fullscreen"],
  "cwd": "{port}",
  "console": false,
  "env": { "MY_PROVIDER_MODE": "release" }
}
```

- `run`: `.exe` runs directly; `.bat`/`.cmd` through `cmd.exe`; `.ps1` through PowerShell (`-ExecutionPolicy Bypass`).
- `cwd`: working folder. Default: the folder of the file in `run`.
- `console`: `true` shows the console window (good for a `.bat` that asks something). Default `false`.
- `env`: extra variables.
- `label`: button name (only in `play` with more than one way to play). Plain text or one per language (see [Text per language](#text-per-language)).
- `admin`: asks for administrator permission (UAC window). If the player declines, it's an error — unless `optional` is `true`.
- `optional` (setup): failed or declined? Carries on.
- `once` (setup): runs only on the first install, not on updates.
- `ini` + `set` (setup and beforePlay, instead of `run`): writes keys into a `key = value` file without touching the rest (comments, other keys). Creates the file if it doesn't exist. E.g. `{ "ini": "{port}/launcher.ini", "set": { "game_dir": "{game}" } }` points the port's launcher at the game folder.
- `gpu` (setup and beforePlay): `"nvidia"` or `"amd"` — the step only runs when the launcher detects that graphics card (to test: variable `LAUNCHER_GPU=nvidia`).
- `json` + `set` (setup and beforePlay, instead of `run`): like `ini`, for a JSON settings file. A key with dots goes into an object inside an object (`"paths.gameDir"` → `{ "paths": { "gameDir": … } }`), creating what's missing; the rest of the file stays. Creates the file if it doesn't exist; if the file isn't valid JSON, stops with an error instead of overwriting it. E.g. `{ "json": "{port}\\launcher-config.json", "set": { "paths.gameDir": "{game}" } }` (VODKA).
- `unless` (with `ini`, `json` or `text`): a file or folder path; the step is skipped while it exists (Suspect).
- `text` + `content` (setup and beforePlay, instead of `run`): writes the whole file with that text, for a port that reads a bare value from it. Creates the file if it doesn't exist. E.g. `{ "text": "{port}/game-dir.txt", "content": "{game}" }` (Larp More Better).
- `clancy` (only in `play`, for Clancy ports): `"series-x"`, `"series-s"` or `"ini"`. Plays directly, without opening the Clancy launcher, but the same way its PLAY button does: reads the choices in `{port}/launcher.ini`, writes the game's `settings.ini` and `menu_style.ini` in `{port}/data/<TitleId>/`, passes the same `CLANCY_*` variables (data folder, DLSS/FSR/XeSS, skip intro, mouse…) and runs `{port}/bin/clancy.exe run <game> --execute --console <value>`. `"ini"` uses the console chosen in the Clancy launcher. The output goes to `{port}/logs/play.log` and `play-out.log`, with no window. `run` is optional (default `{port}/bin/clancy.exe`). E.g. `{ "label": "Series X", "clancy": "series-x" }`.

Everything `setup` and `play` run is fine with `/` in paths (`{port}/bin/x.ps1`).

Placeholders (valid in `run`, `args`, `cwd`, `env`, `ini`/`json`/`set`/`text`/`content` and `saves`):

| Placeholder | Becomes |
|---|---|
| `{game}` | game folder |
| `{exe}` | path of `game_scarlett_master.exe` |
| `{port}` | this provider's folder (`<ports folder>\<id>`) |
| `{ports}` | ports folder |
| `{appdata}` | `%APPDATA%` (`AppData\Roaming`) |
| `{localappdata}` | `%LOCALAPPDATA%` (`AppData\Local`) |

Scripts also get the variables `LAUNCHER_GAME_DIR`, `LAUNCHER_GAME_EXE`, `LAUNCHER_PORT_DIR`,
`LAUNCHER_PORTS_DIR`, `LAUNCHER_PORT_ID` and `LAUNCHER_PORT_VERSION` (installed tag).

The output of `setup` and `beforePlay` goes to `data\logs\provider-<id>.log`, next to the launcher.

## GitHub limits

Without a login, GitHub allows 60 requests per hour per computer. The launcher checks on opening, every 6 hours
and on the Check button, with a cache (a "not modified" answer doesn't count toward the limit). Private repositories don't work.
