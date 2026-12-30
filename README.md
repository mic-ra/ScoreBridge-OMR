# ScoreBridge OMR — Standalone Offline Desktop App

**Version:** `3.2.0`

**ScoreBridge OMR** is a native, fully offline Optical Music Recognition (OMR) desktop application built with **Rust + Tauri v2**. It runs in its **own standalone native desktop window** (`ScoreBridge OMR - 3.2.0`, using the OS WebView2 runtime with no Chromium/Electron bloat and no web browser dependency) and converts printed or scanned sheet music (`PNG`, `JPG`, `JPEG`, `WEBP`, multi-page `PDF`) into MusicXML 4.0 through a **semi-automatic, guided 15-step workflow** where every step builds on your interactive corrections — without cloud APIs, AI model services, or internet access.

At Step 15 (**Partitur**), you can inspect the multi-part preview, play back audio, export `.musicxml`, or open the score directly in **MuseScore**.

**Documentation:** Read the full guide in the **[GitHub Wiki](https://github.com/mic-ra/ScoreBridge-OMR/wiki)** (source Markdown in [`wiki/`](wiki/Home.md), automatically synced by `.github/workflows/sync-wiki.yml`).

---

## Key Features

- **Native Rust / Tauri v2 App Window & Startup Splash:** Opens a branded startup splash screen immediately on launch (`--splash-preview` supported) and runs natively via **Tauri v2** (`ScoreBridge OMR - 3.2.0`) with native Rust OMR processing (`omr-core`) and no bundled Node.js/Electron runtime.
- **Full-Viewport Workbench UI:** Equal-width, full-height Step 1 upload and **Active Source** preview panels, edge-to-edge top 15-step breadcrumb bar with app-wide **Fullscreen (`Shift+F`)** and **Settings** (including the bilingual **Shortcut cheatsheet** modal) on the right, full-height **drag-resizable right side panel (`^` to toggle)** (280–760 px, double-click to reset, saved locally, with dynamically expanding lists), aligned `min-h-12` toolbar and side-panel headers, and full-space overlay canvas / score preview with **box-zoom (`Z`)**, **trackpad/touch pinch-to-zoom**, **`Ctrl+Z` Undo**, **`Ctrl+←/→`** step navigation, **`Ctrl+0/1/2`** fit modes, and complete button tooltips.
- **Semi-Automatic 15-Step Workbench & Resumable Auto-Detection:** Inspect and edit every detection layer directly on the score — (1) Upload / PDF Page Picker, (2) Staff Lines, rigid whole-staff dragging, bidirectional MuseScore-rule System (`| System`) / Bracket (`[`) / Brace (`{`) / Track / Instrument sync, 1–4 voices stepper, Instrument OCR & bilingual EN/DE Transposition labels, (3) 5-icon Barline bar, centered overlays & Repeat detection, (4) Clefs, (5) Key Signatures, (6) Time Signatures (`Alt+↑`/`Alt+↓` & `+` add tool), (7) Noteheads (with ledger-line pre-pass, barline masking & stacked hollow-notehead chord separation), (8) Durations / Beams (re-synced) / Dots / Voices 1–4 & Measure checklist, (9) Rests & Measure checklist, (10) Ties & Slurs (bottom-up quadratic curve detection), (11) Local Accidentals, (12) Chord Symbols (`DE`/`EN`, auto-confirming search bands on **Akkorde suchen**), (13) Measure & Voice Review Matrix, (14) Multi-Verse Lyrics (table/inline entry, auto-confirming search bands on **Liedtext suchen**), and (15) Confirmed Multi-Part Score Preview & Audio Playback. Every step includes a unified **target-step Auto-detection bar** above **Back / Next** that resumes directly from the active step up to any chosen target (default `15. Score`).
- **100% Offline Rust CV (`omr-core`) + Tesseract OCR:** Runs classical computer vision natively in Rust (`omr-core`, with `omr-wasm` for Node/web preview) and offline `tesseract.js` Web Worker OCR using locally bundled `/tesseract/` worker/LSTM WASM core scripts (`workerBlobURL: false`, zero CDN calls) and `tessdata/` (`deu` & `eng`) via a read-only `tessdata://` protocol.
- **One-Click MuseScore Launch:** Export standard MusicXML 4.0 (`score-partwise`) or click **In MuseScore öffnen** in Step 15 to launch a locally installed MuseScore with your score.
- **Language Support (English Default / Deutsch):** Switch between **English** (default) and **Deutsch** anytime in **Settings**.
- **Built-in GitHub Update Check:** Checks `https://github.com/mic-ra/ScoreBridge-OMR` on startup (enabled by default, toggleable via switch) or manually in **Settings** (`Installed v3.2.0`), with direct download links for Portable and Installer releases.

---

## Windows Standalone Packages (Portable ZIP & Setup EXE, No Admin Required)

Both a **Portable Windows Archive** (`ScoreBridgeOMR-Portable-v3.2.0-x64.zip`) and a per-user **Windows NSIS Setup Installer** (`ScoreBridgeOMR-Setup-v3.2.0-x64.exe`) are built automatically by `.github/workflows/build-windows-installer.yml`. Both run inside their own native Tauri v2 desktop window and bundle the offline OCR language data (`deu` & `eng`).

### Building Both Packages with GitHub Actions

1. Open the **Actions** tab on GitHub.
2. **Build Windows Installer & Portable** starts automatically on every push to `main`, on `v*` version tags (such as `v3.2.0`), or via manual **Run workflow**.
3. Download either artifact from the workflow summary:
   - **`ScoreBridgeOMR-Windows-Portable`** *(extract & run — no installation)*:
     - `ScoreBridgeOMR-Portable-v3.2.0-x64.zip`
     - `ScoreBridgeOMR-Portable-v3.2.0-x64.zip.sha256`
   - **`ScoreBridgeOMR-Windows-Installer`** *(optional Start Menu / Desktop installation)*:
     - `ScoreBridgeOMR-Setup-v3.2.0-x64.exe`
     - `ScoreBridgeOMR-Setup-v3.2.0-x64.exe.sha256`

### Option A: Portable App (Extract & Run Directly)

1. Download **`ScoreBridgeOMR-Portable-v3.2.0-x64.zip`** and extract it to any writable folder (Desktop, Downloads, USB drive).
2. Double-click **`ScoreBridgeOMR.exe`** — ScoreBridge OMR shows its branded startup splash screen immediately and opens in its own native desktop window (`ScoreBridge OMR - 3.2.0`).
3. Because the `.portable` marker file sits alongside `ScoreBridgeOMR.exe`, settings and MusicXML exports are stored in `data/` right next to the executable (with automatic fallback to `%LOCALAPPDATA%\ScoreBridgeOMR\data` if the directory is read-only). No installation, browser, or internet access is required.

### Option B: Verifying & Running the Windows Setup Installer

Verify the SHA-256 checksum in PowerShell before running either download:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Setup-v3.2.0-x64.exe
Get-Content .\ScoreBridgeOMR-Setup-v3.2.0-x64.exe.sha256
```

The Setup installer (`ScoreBridgeOMR-Setup-v3.2.0-x64.exe`) installs per-user without administrator rights, offers **English** and **German** setup dialogs, bundles the offline OCR language data (`deu` + `eng`), and creates Start Menu / Desktop shortcuts for `ScoreBridge OMR`.

---

## Local Development & Desktop Packaging

```bash
npm install --legacy-peer-deps
npm run dev
```

Available scripts:
- `npm run dev` — Starts the local Vite + Express browser development preview server on port 3000.
- `npm run build` — Builds the frontend UI into `dist/`.
- `npm run build:wasm` — Compiles `rust/crates/omr-wasm` to `pkg-omr-wasm/`.
- `npm run check:version` — Verifies version consistency across `package.json`, `rust/Cargo.toml`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- `npm run prepare:tauri-resources` — Stages offline `deu.traineddata.gz` and `eng.traineddata.gz` into `src-tauri/resources/tessdata/`.
- `npm run build:desktop` — Checks versions, stages Tauri OCR resources, optionally builds `omr-wasm`, and builds `dist/`.
- `npm run build:tauri` (alias `npm run build:win`) — Builds the native Tauri v2 desktop binary and NSIS Setup installer (requires Rust stable toolchain and Tauri v2 system deps).
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).

Run diagnostics self-check on a compiled Tauri executable:

```powershell
.\ScoreBridgeOMR.exe --check
```

---

## External Applications, Bundled Components

- **External Applications (Optional):**
  - **MuseScore (optional, user-installed):** Used only when you click **In MuseScore öffnen** in Step 15 (or set a custom path in Settings) to open the generated `.musicxml` score externally. ScoreBridge OMR and `.musicxml` export work without MuseScore installed.
  - **GitHub Releases API (`https://github.com/mic-ra/ScoreBridge-OMR`, optional):** Contacted solely for release/version update checks (on startup if enabled in Settings, or when clicking **Check for updates**). Can be disabled via the **Check automatically on startup** switch for strict zero-network operation.
  - **No Poppler / No External PDF Tools / No System Browser Needed:** External tools such as **Poppler (`pdftoppm`)**, **Audiveris**, or system browsers (**Edge/Chrome**) are **not** required or used.
- **Bundled / Native Runtime Components:**
  - **Rust + Tauri v2** (native desktop shell, `omr-core` CV engine, `reqwest` rustls-tls updater, safe MuseScore launcher, OS WebView2 window)
  - **PDF.js (`pdfjs-dist`)** (in-app client-side PDF page rasterization)
  - **Tesseract.js** + `@tesseract.js-data/deu` / `@tesseract.js-data/eng` (bundled offline OCR for instrument names, chords, and lyrics via `tessdata://`)
  - **React**, **Tailwind CSS**, **Lucide Icons**

---

## AI Disclaimer
This application was programmed and iteratively developed using **Google AI Studio**. The built desktop application itself operates purely locally offline using classical computer vision and Tesseract OCR — it does **not** send sheet music to Google AI Studio, cloud LLMs, or external servers, and requires no API keys.

---

## Security & Privacy Design

- **Strict Tauri v2 Capabilities & CSP:** Runs with minimal window capabilities (`core:default`, `core:window:default`, `core:window:allow-close`), strict CSP (`'wasm-unsafe-eval'`, `worker-src 'self' blob:`, `object-src 'none'`, `frame-ancestors 'none'`), and single-instance locking.
- **Zero Local HTTP Server & Fully Local OCR Assets:** Frontend-to-backend calls use Tauri IPC (`window.__TAURI_INTERNALS__.invoke`), bundled same-origin `/tesseract/` worker/LSTM WASM core scripts, and a read-only `tessdata://` protocol allowlisted strictly to `deu`/`eng` language files.
- **Safe External Link Guard & Bounded Network/Image Handling:** Only allowlisted `https://github.com/...` / `githubusercontent.com` URLs can be opened externally (enforced in both Tauri and browser modes); GitHub update responses are capped at `2 MiB` and instrument-crop RGBA buffers use checked integer math capped at `32 MiB`.
- **Safe MuseScore Launch:** Validates MusicXML output (`<= 20 MB`, blocks `<!ENTITY` and internal DTDs), writes exports atomically into the local `exports/` folder, rejects symlinks and `Downloads`/`Temp` executable paths, and spawns MuseScore directly without a shell (`Command::new`).
- **CI Packaging Hardening:** Version consistency check (`scripts/check-version-sync.mjs`), SHA-pinned GitHub Actions, `persist-credentials: false`, least-privilege `contents: read`, `--check` verification on the staged portable executable, and `.sha256` checksum generation for every release artifact.
