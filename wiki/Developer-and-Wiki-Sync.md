# Developer and Wiki Sync

## Project Structure

| Path | Responsibility |
| :--- | :--- |
| `src-tauri/` | Native **Rust + Tauri v2** desktop shell (`paths.rs`, `config.rs`, `check.rs`, `splash.rs`, `url_guard.rs`, `commands/{musescore,omr,updater}.rs`, `icons/`) |
| `rust/crates/omr-core/` | Pure-Rust classical OMR computer-vision engine (preprocessing, geometry Steps 2–12, lyric bands, single-shot OMR) |
| `rust/crates/omr-wasm/` | WebAssembly wrapper for `omr-core` used by Node/browser parity tests and dev preview |
| `server.ts` | Local Vite + Express dev preview server (`npm run dev` on port `3000`; not shipped in the Tauri desktop app) |
| `src/services/desktopBridge.ts` | Unified backend adapter routing calls to Tauri IPC in desktop mode or `/api/*` in dev preview |
| `src/services/tauriOcrEngine.ts` | Offline Tesseract Web Worker OCR bridge using locally bundled `/tesseract/` worker/LSTM WASM cores (`workerBlobURL: false`), `tessdata://` language files, and Rust-masked crops |
| `src/App.tsx` | Top-level workbench shell, Settings popover, startup/manual GitHub update checker |
| `src/components/GuidedOmrWorkspace.tsx` | 15-step workflow orchestration, breadcrumb bar, and right side panel |
| `src/components/GuidedOverlayCanvas.tsx` | Interactive overlay editor (Steps 2–14) with 5-color convention |
| `src/components/SidePanelResizeHandle.tsx` | Drag-resizable right panel hook and accessible separator |
| `src/components/ConfirmedScoreWorkspace.tsx` | Step 15 score preview, playback mixer, MusicXML export, MuseScore launch, and PDF page picker |
| `src/utils/` | MusicXML 4.0 builder, chord/lyric parsers, GitHub update checker, `i18n.ts` |
| `scripts/` | Icon generator (`generate-icon.mjs`), Tauri resource stager (`prepare-tauri-resources.mjs`), version checker (`check-version-sync.mjs`), WASM builder (`build-omr-wasm.mjs`), and OMR parity scripts |
| `wiki/` | Source Markdown files synced automatically to the GitHub Wiki |
| `.github/workflows/` | Rust/WASM/Tauri CI (`rust-omr-ci.yml`), Windows installer & portable packaging (`build-windows-installer.yml`), and wiki sync (`sync-wiki.yml`) |
| [`PRD.md`](https://github.com/mic-ra/ScoreBridge-OMR/blob/main/PRD.md) | Internal repository specification and changelog (German; single source of truth kept in the repo rather than the wiki) |

## Tauri IPC Commands

| Command | Purpose |
| :--- | :--- |
| `get_desktop_status` | Desktop version, portable flag, `uiLanguage`, `musescoreDetectedPath`, `autoCheckUpdates`, fixed `githubRepo` |
| `desktop_heartbeat` | Keep-alive heartbeat |
| `focus_main_window` | Reclaim native window and inner WebView2 keyboard focus (`MoveFocus(PROGRAMMATIC)` on Windows) after OS file dialogs or drag-and-drop |
| `update_desktop_settings` | Atomically persist `uiLanguage`, `musescorePath`, and `autoCheckUpdates` to `runtime-config.json` |
| `check_desktop_updates` | Check `mic-ra/ScoreBridge-OMR` releases/tags on GitHub (`reqwest`, `rustls-tls`, 8 s timeout) |
| `open_in_musescore` | Validate and atomically write `.musicxml`, then launch MuseScore without a shell |
| `open_external_url` | Open allowlisted HTTPS GitHub URLs safely in the default browser |
| `omr_guided_init` | Initialize native `omr-core` session from uploaded image or rasterized PDF page |
| `omr_guided_step` | Run native CV detection for guided Steps 1–12 |
| `omr_detect_lyric_bands` | Detect candidate lyric row bands under staves (Step 14) |
| `omr_get_session_raster` | Retrieve grayscale/binary raster buffers for offline WebView OCR |
| `omr_extract_instrument_crops` | Extract masked instrument-label crops for Step 2 OCR |
| `omr_read_tessdata_file` | Read allowlisted `deu`/`eng` traineddata fallback over IPC |

## NPM Scripts

- `npm run dev` — Local Vite + Express dev preview server on port `3000`.
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run build` — Build frontend bundle into `dist/`.
- `npm run build:wasm` — Build `rust/crates/omr-wasm` to `pkg-omr-wasm/`.
- `npm run check:version` — Verify `package.json`, `rust/Cargo.toml`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json` match.
- `npm run prepare:tauri-resources` — Stage `deu.traineddata.gz` and `eng.traineddata.gz` into `src-tauri/resources/tessdata/`.
- `npm run build:desktop` — Check versions, stage Tauri OCR resources, optionally build `omr-wasm`, and build `dist/`.
- `npm run build:tauri` (alias `npm run build:win`) — Build the native Tauri v2 desktop binary and NSIS Setup installer.

## Automatic GitHub Wiki Sync

GitHub Wikis live in a separate git repository (`<repo>.wiki.git`). The workflow **`.github/workflows/sync-wiki.yml`** automatically mirrors `wiki/*.md` into the GitHub Wiki whenever changes under `wiki/` are pushed to `main` (or when triggered manually under **Actions → Sync GitHub Wiki**).

## Windows CI Build Guarantees

The workflow **`.github/workflows/build-windows-installer.yml`** enforces:

- **Cross-manifest version consistency:** Validates `package.json`, `rust/Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and any `v*` Git tag via `scripts/check-version-sync.mjs`.
- **Single verified Tauri build:** Builds `scorebridge-omr.exe` + per-user NSIS Setup EXE (`English`/`German`) once, runs `ScoreBridgeOMR.exe --check` against the staged portable directory (verifying `ok`, `isPortable`, `distReady`, `runtimeConfigReady`, `tessdata.deu`, `tessdata.eng`, and `version`), and zips it cleanly into `ScoreBridgeOMR-Portable-v<version>-x64.zip`.
- **Automatic triggers:** Runs on every push to `main`, on `v*` version tags, or via manual `workflow_dispatch`.
- **Safety & integrity:** Uses least-privilege `contents: read`, SHA-pinned actions (`checkout`, `setup-node`, `upload-artifact`), `persist-credentials: false`, Cargo caching (`Swatinem/rust-cache@v2`), `concurrency`, a 30-minute timeout, verified `.sha256` checksum files for both artifacts, and `if-no-files-found: error`.

## Release Checklist

1. Bump the version consistently across `package.json`, `rust/Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (including window title), `index.html`, fallback constants (`vite.config.ts`, `src/App.tsx`, `src/utils/githubUpdateChecker.ts`), `README.md`, `PRD.md`, and `wiki/`.
2. Verify with `npm run check:version`, `npm run lint`, `npm run build`, and `cargo test --manifest-path src-tauri/Cargo.toml`.
3. Push to `main` (triggers CI, **Sync GitHub Wiki**, and **Build Windows Installer & Portable**) and create a matching Git tag/release (for example `v3.2.3`) attaching the 4 inner release files (`.zip`, `.zip.sha256`, `.exe`, `.exe.sha256`).
