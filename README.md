# ScoreBridge OMR — Standalone Offline Desktop App

**Version:** `2.0.0`

**ScoreBridge OMR** is a local, fully offline Optical Music Recognition (OMR) desktop application. It converts printed or scanned sheet music (PNG, JPG, JPEG, WEBP, PDF) into MusicXML 4.0 through a **semi-automatic, guided 15-step workflow** where every step builds on your interactive corrections — without cloud APIs, AI model services, or internet access.

At Step 15 (**Partitur**), you can review, play back audio, export `.musicxml`, or open the score directly in **MuseScore**.

---

## Key Features

- **Semi-Automatic 15-Step Workbench:** Inspect and correct every detection stage directly over your sheet music image — (1) Upload/PDF Page Picker, (2) Staff Lines & Accolades, (3) Barlines, (4) Clefs, (5) Key Signatures, (6) Time Signatures, (7) Noteheads, (8) Durations/Beams/Voices 1–4, (9) Rests, (10) Ties/Slurs, (11) Accidentals, (12) Chord Symbols, (13) Bar Review Matrix, (14) Multi-Verse Lyrics, and (15) Confirmed Score Preview & Audio Playback.
- **100% Offline Classical CV + Tesseract OCR:** Runs entirely locally using classical computer vision and offline `tesseract.js` (`@tesseract.js-data/deu` & `@tesseract.js-data/eng`).
- **One-Click MuseScore Launch:** Export standard MusicXML 4.0 (`score-partwise`) or click **Open in MuseScore** (`In MuseScore öffnen`) in Step 15 to launch MuseScore automatically with your score.
- **Language Support (English Default / Deutsch):** Choose **English** (default) or **German** during Windows setup and switch anytime in **Settings**.

---

## Windows Packages (Installer & Portable, No Admin Required)

Both a per-user **Windows Installer** (`ScoreBridgeOMR-Setup-v2.0.0-x64.exe`) and a zero-install **Portable Windows ZIP** (`ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip`) are built automatically by `.github/workflows/build-windows-installer.yml`.

### Building Both Packages with GitHub Actions

1. Open the **Actions** tab in GitHub.
2. Run **Build Windows Installer & Portable** manually (or push a version tag such as `v2.0.0`).
3. Download either artifact from the workflow summary:
   - **`ScoreBridgeOMR-Windows-Installer`**:
     - `ScoreBridgeOMR-Setup-v2.0.0-x64.exe`
     - `ScoreBridgeOMR-Setup-v2.0.0-x64.exe.sha256`
   - **`ScoreBridgeOMR-Windows-Portable`** *(no installation — unzip & run)*:
     - `ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip`
     - `ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip.sha256`

### Option A: Portable App (Zero Install)

1. Extract `ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip` anywhere (Desktop, Documents, USB drive).
2. Double-click **`ScoreBridgeOMR.vbs`** (silent windowless launch) or **`Start-ScoreBridgeOMR.cmd`**.
3. Node.js 22, `tesseract.js` + offline `deu`/`eng` language packs, and settings are already bundled inside `ScoreBridgeOMR/` (`data/runtime-config.json`). No registry entries, shortcuts, or internet access are required.

### Option B: Verifying & Running the Windows Installer

Verify the SHA-256 checksum in PowerShell before installing:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Setup-v2.0.0-x64.exe
Get-Content .\ScoreBridgeOMR-Setup-v2.0.0-x64.exe.sha256
```

During installation:
1. Choose **English** (default) or **Deutsch**.
2. Portable **Node.js 22** (verified against official `SHASUMS256.txt`) is installed under `%LOCALAPPDATA%\ScoreBridgeOMR\node` alongside offline OCR language data (`deu` + `eng`).
3. Strict user-only Windows ACLs (`icacls`) protect `%LOCALAPPDATA%\ScoreBridgeOMR`.
4. Launch **ScoreBridge OMR** from the Start Menu or Desktop shortcut — it opens in a clean standalone app window (`msedge.exe --app` / local loopback `127.0.0.1`) with zero console window.

---

## Local Development & Manual Desktop Run

```bash
npm install
npm run dev
```

Available scripts:
- `npm run dev` — Starts the local development server on port 3000.
- `npm run build` — Builds the frontend UI into `dist/`.
- `npm run build:desktop` — Builds `dist/` and bundles the standalone server into `dist-desktop/scorebridge-desktop.mjs`.
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).

Run the standalone bundle manually:

```bash
NODE_ENV=production node dist-desktop/scorebridge-desktop.mjs --desktop --port=3000
```

Run diagnostics check:

```bash
node dist-desktop/scorebridge-desktop.mjs --check
```

---

## Security & Privacy Design

- **Localhost-only Desktop Binding:** In `--desktop` mode, the server binds strictly to `127.0.0.1` on an ephemeral free port, enforces local `Host`/`Origin` validation, and shuts down automatically when no client window remains open (`--auto-exit`).
- **Safe MuseScore Launch:** Validates MusicXML output (`<= 20 MB`, blocks `<!ENTITY` and internal DTDs), writes exports into `%LOCALAPPDATA%\ScoreBridgeOMR\exports`, and spawns MuseScore directly with `shell: false` (no shell interpolation).
- **Installer Hardening:** HTTPS-only Node.js download with mandatory SHA-256 verification, `npm --ignore-scripts`, `manifest.sha256` verification (`--check`), and user-only `icacls` permissions.
