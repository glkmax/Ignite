# install.json — game install steps

> Português: [LEIA-ME.md](LEIA-ME.md)

It lives in `resources\game` inside the installed launcher. It's read again on every install (no need to reopen the launcher).
It isn't part of this repository or of the releases: each user supplies their own.

To start, copy [`install.example.json`](install.example.json) to `install.json` and fill it in with your own
source. The example only has placeholder links (`example.com`) and an empty magnet; it shows every step type,
including the `move` that puts `game_scarlett_master.exe` at the root of the game folder.

```json
{
  "steps": [
    { "id": "game", "label": "Downloading the game", "type": "magnet", "magnet": "magnet:?xt=urn:btih:..." },
    { "id": "parts", "label": "Downloading files", "type": "download", "urls": ["https://..."] },
    { "id": "extract", "label": "Extracting", "type": "extract", "archive": "{game}/_launcher_tmp/x.part1.rar" }
  ]
}
```

It's a list of steps, run in order. The `magnet` step has to be the **first** one (it downloads with aria2 into
the folder the player picked). The others run after it. Finished steps are recorded: if one fails,
"Try again" carries on from what was left.

`{game}` = game folder. Every path has to stay inside it. When the torrent has its own folder (aria2 downloads it
into `<picked folder>\<torrent name>`), `{game}` is that folder, not the one the player picked: extras, the
executable and the ports all go next to the game files. A single-file torrent keeps the picked folder.

## Step types

| type | fields | what it does |
|---|---|---|
| `magnet` | `magnet` | first item only; downloads the torrent. Empty = "link not configured" |
| `download` | `urls` (list) or `url`, `to` (folder, default `{game}`) | downloads over http(s); a file already downloaded is skipped |
| `extract` | `archive`, `to` (default `{game}`), `flatten` (default true) | extracts with 7-Zip (multi-part .rar: point to part 1). `flatten`: if there's a single folder at the root, uses its contents |
| `move` | `from`, `to` | moves/renames |
| `delete` | `paths` (list) or `path` | deletes files/folders |

Each step has an `id` (unique; don't change it once published) and a `label` (text on screen).

## Changing the source later
- The first step has to be the magnet for now: without one, the launcher shows "link not configured" and doesn't install.
- The .rar downloads becoming a magnet: change the first item's `magnet` and delete the `download`/`extract` steps.
- (There's no `magnet` outside the first item yet; ask for it when you need it.)

Note: Discord CDN links expire (`ex`/`hm` parameters). An expired link gives HTTP 403/404 and the launcher says so.
