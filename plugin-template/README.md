# Nightingale plugin template

A minimal Python data source plugin for Nightingale. Copy this folder, change
`plugin.json`, replace the example search/resolve/download functions with your
service, and install it from **Settings → Plugins**.

The example answers every search with one demo result (`ref_id: "demo"`) and
downloads a generated two-second WAV tone, so you can verify the whole search →
download → analyze flow without any external service.

Python is the recommended starting point for data source plugins: they are
usually process wrappers around an API, `yt-dlp`, or another CLI, and Python lets
you iterate without a build step. The YouTube plugin is a real Python example.
Use a compiled binary instead when you need zero runtime dependencies or
faster startup; non-Python executables are launched directly on every platform
(`.exe` on Windows).

## Install while developing

In **Settings → Plugins**, use **Choose folder** (or type the path) and press
**Add plugin**. You can also push the folder to a public GitHub repository and
enter its repository or folder link:

- `https://github.com/<owner>/<repo>` — repository root
- `https://github.com/<owner>/<repo>/tree/<branch>` — a branch
- `https://github.com/<owner>/<repo>/tree/<branch>/<subfolder>` — a subfolder

Nightingale copies the folder into `<data dir>/plugins/<plugin id>/`, validates
`plugin.json`, and enables it as a library source. GitHub imports download the
repository archive and extract it; the repository must contain `plugin.json` at
the root, in the selected subfolder, or within two folder levels.

`plugin.json` points at `plugin.py`. On every platform Nightingale runs `.py`
plugins with its bundled Python when available, falling back to the system
Python (`py -3` / `python` / `python3`). Keep `executable` relative and inside
the plugin folder, or use an absolute path. The host starts the plugin with the
plugin folder as its working directory and adds Nightingale's bundled `ffmpeg`
folder to `PATH`.

## The contract

Nightingale talks to the plugin over stdin/stdout using **one JSON object per
line**. Log diagnostics to **stderr** only; stdout is reserved for protocol
messages. The host starts the process for a request, optionally sends
`set_config`, waits for the matching response, and stops the process when done.

Every request has a unique numeric `req_id` and a `verb`. Every response must
echo the same `req_id`, include `"ok": true` or `"ok": false`, and on failure
include an `"error"` string. Asynchronous events are separate messages without
`req_id`.

### Manifest (`plugin.json`)

```json
{
  "id": "community.example",
  "name": "Example",
  "version": "1.0.0",
  "executable": "plugin.py",
  "args": [],
  "capabilities": ["search", "download"],
  "settings": []
}
```

- `id`: stable unique lowercase identifier matching `[a-z0-9._-]+`, not ending in a dot.
- `name`, `version`: displayed in Settings.
- `executable`: relative to the plugin folder (no `..`, must stay inside) or an
  absolute path.
- `args`: optional fixed argument list.
- `capabilities`: subset of `search`, `download`, `stream`. `stream` is reserved
  for a future streaming transport; download-only plugins should declare
  `search` and `download`.
- `settings`: array of setting schemas rendered by Nightingale:

| `type` | JSON value | Extra fields |
| --- | --- | --- |
| `string` | string | `required` |
| `secret` | string (encrypted at rest by Nightingale) | `required` |
| `number` | number | `min`, `max`, `default` |
| `boolean` | boolean | `default` |
| `select` | string from `options` | `options`, `default` |

Every setting has `key` and `label`; `key` is an identifier (`[A-Za-z0-9._-]+`).
Nightingale validates values against the schema before saving them. Secrets are
stored encrypted in `config.json` and sent to the plugin as plaintext in
`set_config`.

### Requests from Nightingale

```jsonc
{ "req_id": 1, "verb": "capabilities" }
{ "req_id": 2, "verb": "health" }
{ "req_id": 3, "verb": "get_config", "config": { /* persisted values */ } }
{ "req_id": 4, "verb": "set_config", "config": { /* new values */ } }
{ "req_id": 5, "verb": "search", "query": "never gonna", "limit": 25 }
{ "req_id": 6, "verb": "resolve", "ref_id": "dQw4w9WgXcQ" }
{ "req_id": 7, "verb": "download", "ref_id": "dQw4w9WgXcQ", "dest": "/abs/cache/source-id/placeholder.wav" }
```

- `capabilities`: respond
  `{ "req_id": 1, "ok": true, "capabilities": ["search", "download"] }`.
- `health`: respond `{ "req_id": 2, "ok": true }` when ready; an error response
  marks the plugin unavailable in Settings.
- `get_config` / `set_config`: return or accept the settings object. Nightingale
  sends persisted settings before search/resolve/download when settings exist.
- `search`: return up to `limit` results:
  ```json
  {
    "req_id": 5,
    "ok": true,
    "results": [
      {
        "ref_id": "dQw4w9WgXcQ",
        "title": "…",
        "artist": "…",
        "album": null,
        "genre": null,
        "duration_secs": 213.0,
        "is_video": true,
        "cover_url": "https://…",
        "container": "mp4"
      }
    ]
  }
  ```
  `ref_id`, `title`, `artist` and a positive `duration_secs` are required; long
  strings are rejected. `album`, `genre`, `cover_url` and `container` may be
  `null`. `container` is an alphanumeric extension such as `mp3`, `mp4`, `wav`.
- `resolve`: return `{ "req_id": 6, "ok": true, "result": { /* same fields as a search result */ } }`.
  The returned `ref_id` must match the requested one.
- `download`: download `ref_id` to the exact absolute path in `dest`. The folder
  already exists and is inside Nightingale's cache. Respond only after the file
  is completely written:
  ```json
  { "req_id": 7, "ok": true, "file_hash": "", "path": "/abs/cache/source-id/placeholder.wav" }
  ```
  On failure respond `{ "req_id": 7, "ok": false, "error": "…" }`. Nightingale
  computes the real content hash itself after download.

### Progress events

During `download`, emit unsolicited lines without `req_id`:

```json
{ "event": "download_progress", "ref_id": "dQw4w9WgXcQ", "pct": 42 }
```

`pct` is clamped to `0..100`. Nightingale emits its own progress/done/failed
events to the UI after receiving them; the plugin does not need a `req_id` for
progress.

### Lifecycle and limits

- Nightingale spawns the process per operation and stops it afterwards; write
  each response immediately and flush stdout.
- Every response line is capped (8 MiB); malformed JSON, unknown events, wrong
  `req_id` values and mismatched `ok` shapes are rejected.
- Search/resolve requests time out after 120 seconds, health after 5 seconds and
  download after one hour.
- Plugins run as the same OS user as Nightingale with full filesystem/network
  access. There is no sandbox: only install plugins you trust, never log secrets,
  and validate anything you receive from remote services.
- Nightingale renders plugin strings as plain text. Do not rely on HTML/Markup.
- Downloaded files are hashed and analyzed like any other remote source. Keep
  the `container` extension accurate so Nightingale can hand the file to the
  analyzer/player.

## Adapting the template

1. Change `plugin.json` (`id`, `name`, `version`, settings, capabilities).
2. Replace `demo_result` with real catalog search results from your service.
3. Replace `resolve` logic with a metadata lookup for the chosen `ref_id`.
4. Replace `write_tone` in the download handler with your download logic; emit
   progress events while bytes arrive.
5. Install from **Settings → Plugins** using the folder picker or a GitHub link.

The full host implementation lives in `app-core/src/plugin/` (`mod.rs`,
`protocol.rs`, `process.rs`, `search.rs`, `github.rs`).
