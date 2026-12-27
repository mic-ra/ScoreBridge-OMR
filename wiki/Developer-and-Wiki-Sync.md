# Developer and Wiki Sync

## Project Structure

| Path | Responsibility |
| :--- | :--- |
| `electron/main.ts`, `electron/preload.ts` | Native Electron window lifecycle, startup splash window (`--splash-preview`), `127.0.0.1` backend launch, portable/installed data resolution, external link allowlist |
| `src/shared/splashScreen.ts` | Electron startup splash HTML/SVG template, stages, and rotating status messages |
| `server.ts` | Express API & desktop runtime (`--desktop`, `--port=0`, `--auto-exit`, `--check`) |
| `src/App.tsx` | Top-level workbench shell, Settings popover, startup/manual GitHub update checker |
| `src/components/GuidedOmrWorkspace.tsx` | 15-step workflow orchestration, breadcrumb bar, and right step panel |
| `src/components/GuidedOverlayCanvas.tsx` | Interactive overlay editor (Steps 2–14) with 5-color convention |
| `src/components/SidePanelResizeHandle.tsx` | Drag-resizable right panel hook and accessible separator |
| `src/components/ConfirmedScoreWorkspace.tsx` | Step 15 score preview, playback mixer, MusicXML export, MuseScore launch, and PDF page picker |
| `src/omr/` | Classical CV engine, offline `tesseract.js` OCR (instruments, chords, lyrics), shared OCR worker |
| `src/utils/` | MusicXML 4.0 builder, chord/lyric parsers, GitHub update checker, `i18n.ts` |
| `scripts/` | Icon & `portable-splash.bmp` generator (`generate-icon.mjs`), Electron staging (`prepare-electron-app.mjs`), Windows packager (`build-electron-win.mjs`) |
| `wiki/` | Source Markdown files synced automatically to the GitHub Wiki |
| `.github/workflows/` | Windows EXE build workflow (`build-windows-installer.yml`) and wiki sync (`sync-wiki.yml`) |
| [`PRD.md`](https://github.com/mic-ra/ScoreBridge-OMR/blob/main/PRD.md) | Internal repository specification and changelog (German; single source of truth kept in the repo rather than the wiki and not bundled into the Electron app) |

## Embedded Local HTTP API (`127.0.0.1`)

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check |
| `GET /api/desktop/status` | Desktop version, data directory, `uiLanguage`, `musescorePath`, `autoCheckUpdates`, fixed `githubRepo` |
| `POST /api/desktop/heartbeat` | Keep-alive heartbeat used in desktop mode |
| `POST /api/desktop/settings` | Persist `uiLanguage`, `musescorePath`, and `autoCheckUpdates` to `runtime-config.json` |
| `POST /api/desktop/check-updates` | Check `mic-ra/ScoreBridge-OMR` releases/tags on GitHub |
| `POST /api/desktop/open-in-musescore` | Validate and write `.musicxml`, then launch MuseScore with `shell: false` |
| `POST /api/omr/recognize` | Single-shot classical OMR endpoint |
| `POST /api/omr/guided/init` | Initialize guided workflow from uploaded image or rasterized PDF page |
| `POST /api/omr/guided/step` | Run CV detection for a specific guided workflow step |
| `POST /api/omr/guided/detect-instruments` | Offline instrument-name OCR (Step 2) |
| `POST /api/omr/guided/harmonies` | Offline 2D chord-symbol OCR (Step 12) |
| `POST /api/omr/guided/lyric-bands` | Detect candidate lyric row bands under staves (Step 14) |
| `POST /api/omr/guided/lyrics` | Offline multi-verse lyrics OCR (Step 14) |

## NPM Scripts

- `npm run dev` — Local development server on port `3000`.
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run build` — Build frontend bundle into `dist/`.
- `npm run build:desktop` — Build frontend, bundle backend & Electron entrypoints, generate icons, stage `dist-electron-app/` with `manifest.sha256`.
- `npm run build:win` — Run `build:desktop` and package Portable `.exe` + Setup `.exe` + `.sha256` into `dist-installer/`.

## Automatic GitHub Wiki Sync

GitHub Wikis live in a separate git repository (`<repo>.wiki.git`). The workflow **`.github/workflows/sync-wiki.yml`** automatically mirrors `wiki/*.md` into the GitHub Wiki whenever changes under `wiki/` are pushed to `main` (or when triggered manually under **Actions → Sync GitHub Wiki**).

### One-Time Setup on GitHub

1. Open your repository on GitHub → **Settings → Features** and make sure **Wikis** is enabled.
2. Open the **Wiki** tab and create the **first page** once (any placeholder text — GitHub only creates the underlying `.wiki.git` repo after the first page exists).
3. Under **Settings → Actions → General → Workflow permissions**, ensure workflows have read/write permissions if restricted by account defaults *(the workflow itself already requests `permissions: contents: write`)*.
4. Push `wiki/` and `.github/workflows/sync-wiki.yml` to `main` (or run **Actions → Sync GitHub Wiki** manually). Every page inside `wiki/*.md` is then published automatically.

## Windows CI Build Guarantees

The workflow **`.github/workflows/build-windows-installer.yml`** enforces:

- **Artifact-only packaging:** `scripts/build-electron-win.mjs` calls `electron-builder` with `--publish never` (no `GH_TOKEN` required; least-privilege `contents: read` permissions), and `nsis.differentialPackage: false` skips unused `.blockmap` files.
- **Single verified bundle:** Packages the exact `dist-electron-app/` directory that passed `--check` (`manifest.sha256` and `deu`/`eng` OCR checks) without rebuilding twice.
- **Automatic triggers:** Runs on every push to `main`, on `v*` version tags, or via manual `workflow_dispatch`.
- **Consistency & safety:** Validates that `v*` Git tags match `package.json`, caches Electron / `electron-builder` downloads (`actions/cache@v6`), pins `checkout`/`setup-node`/`upload-artifact` to exact commit SHAs, disables `persist-credentials`, applies `concurrency` and a 25-minute timeout, verifies both final `.exe` files against their `.sha256` files, and sets `if-no-files-found: error` on artifact uploads.

## Release Checklist

1. Bump the version consistently across `package.json`, `index.html`, fallback constants (`vite.config.ts`, `server.ts`, `electron/main.ts`, `src/App.tsx`, `src/utils/githubUpdateChecker.ts`, `src/shared/splashScreen.ts`, `scripts/*.mjs`), `README.md`, `PRD.md`, and `wiki/`.
2. Verify with `npm run lint`, `npm run build:desktop` (which also regenerates `electron-resources/portable-splash.bmp`), and `--check`.
3. Push to `main` (which automatically triggers both **Sync GitHub Wiki** and **Build Windows Installer & Portable**) and create a matching Git tag/release (for example `v2.5.1`) attaching the `.exe` and `.sha256` artifacts.
