# ScoreBridge OMR — Standalone Offline Desktop App

**Version:** `2.5.1`

**ScoreBridge OMR** is a native, fully offline Optical Music Recognition (OMR) desktop application. It runs in its **own standalone desktop window** (`ScoreBridge OMR - 2.5.1`, powered by Electron with no web browser dependency) and converts printed or scanned sheet music (`PNG`, `JPG`, `JPEG`, `WEBP`, multi-page `PDF`) into MusicXML 4.0 through a **semi-automatic, guided 15-step workflow** where every step builds on your interactive corrections — without cloud APIs, AI model services, or internet access.

At Step 15 (**Partitur**), you can inspect the multi-part preview, play back audio, export `.musicxml`, or open the score directly in **MuseScore**.

**Documentation:** Read the full guide in the **[GitHub Wiki](https://github.com/mic-ra/ScoreBridge-OMR/wiki)** (source Markdown in [`wiki/`](wiki/Home.md), automatically synced by `.github/workflows/sync-wiki.yml`).

---

## Key Features

- **True Native App Window & Startup Splash (Zero Browser Required):** Opens a branded startup splash screen immediately on launch (plus a matching static pre-extract banner for the portable executable) and runs directly in its own Electron desktop window (`ScoreBridge OMR - 2.5.1`) rather than Microsoft Edge, Chrome, or a browser tab.
- **Full-Viewport Workbench UI:** Equal-width, full-height Step 1 upload and **Active Source** preview panels, edge-to-edge top 15-step breadcrumb bar with **Settings** on the right, full-height **drag-resizable right step menu** (280–760 px, double-click to reset, saved locally, with dynamically expanding lists), and full-space overlay canvas / score preview with **box-zoom (`Ctrl+Z`)** and **`Ctrl++` / `Ctrl+-`** zoom shortcuts.
- **Semi-Automatic 15-Step Workbench & Resumable Auto-Detection:** Inspect and edit every detection layer directly on the score — (1) Upload / PDF Page Picker, (2) Staff Lines, System (`| System`), Bracket (`[`), & Brace (`{`) grouping, 1–4 voices stepper & Instrument OCR, (3) Barlines & Repeats, (4) Clefs, (5) Key Signatures, (6) Time Signatures, (7) Noteheads (with ledger-line pre-pass & stacked hollow-notehead chord separation), (8) Durations / Beams (re-synced) / Dots / Voices 1–4, (9) Rests, (10) Ties & Slurs (bottom-up quadratic curve detection), (11) Local Accidentals, (12) Chord Symbols (`DE`/`EN`, auto-confirming search bands on **Akkorde suchen**), (13) Measure & Voice Review Matrix, (14) Multi-Verse Lyrics (table/inline entry, auto-confirming search bands on **Liedtext suchen**), and (15) Confirmed Multi-Part Score Preview & Audio Playback. Every step includes a unified **target-step Auto-detection bar** above **Back / Next** that resumes directly from the active step up to any chosen target (default `15. Score`).
- **100% Offline Classical CV + Tesseract OCR:** Runs entirely locally using classical computer vision and bundled offline `tesseract.js` (`@tesseract.js-data/deu` & `@tesseract.js-data/eng`).
- **One-Click MuseScore Launch:** Export standard MusicXML 4.0 (`score-partwise`) or click **In MuseScore öffnen** in Step 15 to launch a locally installed MuseScore with your score.
- **Language Support (English Default / Deutsch):** Switch between **English** (default) and **Deutsch** anytime in **Settings**.
- **Built-in GitHub Update Check:** Checks `https://github.com/mic-ra/ScoreBridge-OMR` on startup (enabled by default, toggleable via switch) or manually in **Settings** (`Installed v2.5.1`), with direct download links for Portable and Installer `.exe` releases.

---

## Windows Standalone Packages (Portable EXE & Setup EXE, No Admin Required)

Both a standalone **Portable Windows EXE** (`ScoreBridgeOMR-Portable-v2.5.1-x64.exe`) and a per-user **Windows Setup Installer** (`ScoreBridgeOMR-Setup-v2.5.1-x64.exe`) are built automatically by `.github/workflows/build-windows-installer.yml`. Both run inside their own native desktop window with zero browser requirement and bundle all OCR runtimes offline.

### Building Both Packages with GitHub Actions

1. Open the **Actions** tab on GitHub.
2. **Build Windows Installer & Portable** starts automatically on every push to `main`, on `v*` version tags (such as `v2.5.1`), or via manual **Run workflow**.
3. Download either artifact from the workflow summary:
   - **`ScoreBridgeOMR-Windows-Portable`** *(single-file executable — no installation)*:
     - `ScoreBridgeOMR-Portable-v2.5.1-x64.exe`
     - `ScoreBridgeOMR-Portable-v2.5.1-x64.exe.sha256`
   - **`ScoreBridgeOMR-Windows-Installer`** *(optional Start Menu / Desktop installation)*:
     - `ScoreBridgeOMR-Setup-v2.5.1-x64.exe`
     - `ScoreBridgeOMR-Setup-v2.5.1-x64.exe.sha256`

### Option A: Portable App (Download & Run EXE Directly)

1. Download **`ScoreBridgeOMR-Portable-v2.5.1-x64.exe`** anywhere (Desktop, Downloads, USB drive).
2. Double-click **`ScoreBridgeOMR-Portable-v2.5.1-x64.exe`** — ScoreBridge OMR shows a static unpacking banner (`portable-splash.bmp`), transitions to its Electron startup splash, and opens in its own native desktop window (`ScoreBridge OMR - 2.5.1`).
3. Settings and MusicXML exports are stored in `ScoreBridgeOMR-data/` right next to the portable `.exe` (with automatic fallback to `%LOCALAPPDATA%\ScoreBridgeOMR\data` if the directory is read-only). No installation, browser, or internet access is required.

### Option B: Verifying & Running the Windows Setup Installer

Verify the SHA-256 checksum in PowerShell before running either `.exe`:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Portable-v2.5.1-x64.exe
Get-Content .\ScoreBridgeOMR-Portable-v2.5.1-x64.exe.sha256
```

The Setup installer (`ScoreBridgeOMR-Setup-v2.5.1-x64.exe`) installs per-user without administrator rights, offers **English** and **German** setup dialogs, bundles the offline OCR language data (`deu` + `eng`), and creates Start Menu / Desktop shortcuts for `ScoreBridge OMR`.

---

## Local Development & Desktop Packaging

```bash
npm install --legacy-peer-deps
npm run dev
```

Available scripts:
- `npm run dev` — Starts the local development server on port 3000.
- `npm run build` — Builds the frontend UI into `dist/`.
- `npm run build:desktop` — Builds `dist/`, bundles `scorebridge-desktop.mjs`, compiles `electron/main.ts` + `electron/preload.ts`, generates desktop icons, and stages `dist-electron-app/`.
- `npm run build:win` — Runs `build:desktop` and builds `ScoreBridgeOMR-Portable-v*.exe` and `ScoreBridgeOMR-Setup-v*.exe` (plus `.sha256` checksums) in `dist-installer/`.
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).

Run diagnostics self-check on the staged desktop bundle:

```bash
SCOREBRIDGE_APP_DIR=dist-electron-app SCOREBRIDGE_TESSDATA_DIR=dist-electron-app/tessdata node dist-electron-app/scorebridge-desktop.mjs --check
```

---

## External Applications, Bundled Components

- **External Applications (Optional):**
  - **MuseScore (optional, user-installed):** Used only when you click **In MuseScore öffnen** in Step 15 (or set a custom path in Settings) to open the generated `.musicxml` score externally. ScoreBridge OMR and `.musicxml` export work without MuseScore installed.
  - **GitHub Releases API (`https://github.com/mic-ra/ScoreBridge-OMR`, optional):** Contacted solely for release/version update checks (on startup if enabled in Settings, or when clicking **Check for updates**). Can be disabled via the **Check automatically on startup** switch for strict zero-network operation.
  - **No Poppler / No External PDF Tools / No System Browser Needed:** External tools such as **Poppler (`pdftoppm`)**, **Audiveris**, or system browsers (**Edge/Chrome**) are **not** required or used.
- **Bundled Open-Source Runtime Components:**
  - **Electron** (native desktop application window & Chromium renderer) & **Node.js / Express** (local `127.0.0.1` OMR backend)
  - **PDF.js (`pdfjs-dist`)** (in-app client-side PDF page rasterization)
  - **Tesseract.js** + `@tesseract.js-data/deu` / `@tesseract.js-data/eng` (bundled offline OCR for instrument names, chords, and lyrics)
  - **pngjs** & **jpeg-js** (image decoding), **React**, **Tailwind CSS**, **Lucide Icons**

---

## AI Disclaimer
This application was programmed and iteratively developed using **Google AI Studio**. The built desktop application itself operates purely locally offline using classical computer vision and Tesseract OCR — it does **not** send sheet music to Google AI Studio, cloud LLMs, or external servers, and requires no API keys.

---

## Security & Privacy Design

- **Isolated Electron Window:** Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`, blocks navigation away from the local `127.0.0.1` loopback server, and only opens allowlisted `https://github.com/...` / `githubusercontent.com` links externally.
- **Localhost-only Desktop Engine:** In `--desktop` mode, the embedded server binds strictly to `127.0.0.1` on an ephemeral free port, enforces local `Host`/`Origin` validation, and terminates cleanly when the app window closes.
- **Safe MuseScore Launch:** Validates MusicXML output (`<= 20 MB`, blocks `<!ENTITY` and internal DTDs), writes exports into the local `exports/` folder, and spawns MuseScore directly with `shell: false` (no shell interpolation).
- **CI Packaging Hardening:** `npm install --legacy-peer-deps --ignore-scripts`, `manifest.sha256` verification (`--check`), and `.exe.sha256` checksum generation for every build artifact.
