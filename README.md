# ScoreBridge OMR — Offline MuseScore Plugin

**Version:** `1.0.0`

**ScoreBridge OMR** is a local, fully offline Optical Music Recognition (OMR) plugin for **MuseScore (4.x & 3.6)**. It converts printed or scanned sheet music (PNG, JPG, JPEG, PDF) into MusicXML 4.0 using classical computer vision and offline Tesseract OCR (German & English), and imports the result directly into MuseScore.

It is distributed **exclusively as a local desktop plugin** — there is no public web application, no cloud service, no AI model API, no background daemon, and no open TCP port.

---

## Key Features

- **100% Offline Recognition:** Classical computer vision pipeline (`omr-bridge-cli.mjs`) with Otsu/Sauvola thresholding, staff/system detection, clefs, key signatures, time signatures, noteheads, durations, beams, dots, rests, slurs/ties, and accidentals.
- **Offline OCR (German & English):** Optional instrument name, chord symbol, and lyric recognition powered locally by `tesseract.js` with `@tesseract.js-data/deu` and `@tesseract.js-data/eng` (`deu+eng`, `deu`, or `eng`).
- **Portless One-Shot Architecture:** The MuseScore QML plugin (`ScoreBridgeOMR.qml`) launches `omr-bridge-cli.mjs` once per import under the current user's account, imports the generated MusicXML via `readScore()`, and deletes temporary output immediately afterward.
- **Language Support (English Default / Deutsch):** Choose **English** (default) or **German** during Windows installation and switch anytime inside the plugin's **Settings** menu (`runtime-config.json`).
- **Local Development Studio:** Includes a local browser-based configuration and guided testing UI (`OMR Scanner`, `Plugin Code`, `PRD Document`) for development and plugin generation only.

---

## Windows Installation (Recommended)

A hardened per-user **Inno Setup** installer (`PrivilegesRequired=lowest`, no administrator privileges required) is provided in `installer/windows/`.

### Building the Installer with GitHub Actions

This repository includes `.github/workflows/build-windows-installer.yml`.

1. Open the **Actions** tab in GitHub.
2. Run **Build Windows Installer** manually (or push a version tag such as `v1.0.0`).
3. Download the **ScoreBridgeOMR-Windows-Installer** artifact containing:
   - `ScoreBridgeOMR-Setup-v1.0.0-x64.exe`
   - `ScoreBridgeOMR-Setup-v1.0.0-x64.exe.sha256`

### Verifying & Running the Installer

Before running the installer on Windows, verify its SHA-256 checksum in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Setup-v1.0.0-x64.exe
Get-Content .\ScoreBridgeOMR-Setup-v1.0.0-x64.exe.sha256
```

During installation:
1. Select the setup language (**English** default, or **Deutsch**). This also sets the initial plugin display language.
2. The installer downloads portable **Node.js 22** (verified against official `SHASUMS256.txt`) and **Poppler** (`pdftoppm.exe`, verified via SHA-256) over HTTPS only.
3. Offline OCR runtime and **German + English** language data are installed with `npm --ignore-scripts`.
4. Strict user-only Windows ACLs (`icacls`) are applied to the plugin, runtime, and private temp directories.
5. `runtime-config.json` and `manifest.sha256` are written and a final self-test (`node.exe omr-bridge-cli.mjs --check`) runs automatically.

Then enable the plugin in MuseScore:
**Plugins → Plugin Manager → ScoreBridge OMR (Offline)**

> **Note:** Because the installer is not code-signed, Windows SmartScreen may display an "Unknown publisher" prompt on first launch.

---

## Manual Installation (Windows / macOS / Linux)

1. Build the standalone JavaScript CLI bundle:

   ```bash
   npm install
   npm run build:plugin
   ```

   This creates `dist-plugin/omr-bridge-cli.mjs`.

2. Copy the following files into your MuseScore Plugins folder:
   - `ScoreBridgeOMR.qml` (exported from **Plugin Code** in the local studio or generated via `generateMuseScoreQml`)
   - `dist-plugin/omr-bridge-cli.mjs` (as `omr-bridge-cli.mjs`)

   Default plugin directories:
   - **Windows:** `%USERPROFILE%\Documents\MuseScore4\Plugins\ScoreBridgeOMR\`
   - **macOS:** `~/Documents/MuseScore4/Plugins/ScoreBridgeOMR/`
   - **Linux:** `~/Documents/MuseScore4/Plugins/ScoreBridgeOMR/`

3. Install OCR runtime & language data inside the plugin directory (optional, required for chord/instrument/lyric OCR):

   ```bash
   npm install --omit=dev --ignore-scripts tesseract.js @tesseract.js-data/deu @tesseract.js-data/eng
   ```

4. Ensure **Node.js 20+** and **Poppler** (`pdftoppm`, required for PDF input) are installed and available.

5. Run the self-test (no network ports opened):

   ```bash
   node omr-bridge-cli.mjs --check
   ```

---

## CLI Options (`omr-bridge-cli.mjs`)

| Option | Description |
| :--- | :--- |
| `--check` | Checks Node.js version, Poppler availability, `deu`/`eng` tessdata, current `uiLanguage`, and `manifest.sha256` integrity. |
| `--input="<path>"` | Local input file (`.png`, `.jpg`, `.jpeg`, `.pdf`, max. 50 MB). |
| `--clef=auto\|treble\|bass\|alto` | Optional clef hint (default: `auto`). |
| `--dpi=300` | PDF rasterization resolution (`72`–`600`). |
| `--page=1` | PDF page number (`1`–`9999`). |
| `--quantize=true\|false` | Enable/disable rhythmic auto-quantization. |
| `--dynamics=true\|false` | Enable/disable dynamics export. |
| `--ocr=true\|false` | Enable/disable offline OCR (instruments, chords, lyrics). |
| `--lyric-lang=deu+eng\|deu\|eng` | Lyric OCR language (default: `deu+eng`). |
| `--set-ui-lang=en\|de` | Persists plugin UI language (`en` or `de`) atomically to `runtime-config.json`. |
| `--cleanup="<outputXmlPath>"` | Safely deletes a temporary `scorebridge-out-*/score.musicxml` directory inside the private temp root. |

---

## Security & Privacy Design

- **No open ports or background services:** Runs strictly on demand as a single short-lived process under the logged-in user.
- **No tokens in process lists:** No HTTP listener, no session token arguments.
- **Input & output hardening:** Validates magic bytes (`%PDF-`, PNG, JPEG), file sizes (50 MB input / 20 MB MusicXML output), PNG raster dimensions (max. 12,000 px / 40 MP), and rejects `<!ENTITY` / internal DTD declarations.
- **Path & integrity checks:** Blocks untrusted `Downloads`/`Temp` execution paths, uses a private user-scoped temp folder (`%LOCALAPPDATA%\ScoreBridgeOMR\tmp` on Windows), deletes temporary MusicXML output immediately after import, and verifies `ScoreBridgeOMR.qml` & `omr-bridge-cli.mjs` via `manifest.sha256` during `--check`.
- **Installer hardening:** HTTPS-only downloads, mandatory SHA-256 verification (Node.js official `SHASUMS256.txt` and Poppler SHA-256), `npm --ignore-scripts`, and user-only `icacls` directory permissions.

---

## Local Development Studio

To run the local development & plugin-generator interface:

```bash
npm install
npm run dev
```

Available scripts:
- `npm run dev` — Starts the local development server on port 3000.
- `npm run build:plugin` — Bundles `src/plugin/omrBridgeCli.ts` into `dist-plugin/omr-bridge-cli.mjs`.
- `npm run build` — Builds the local studio frontend.
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).

---

## Repository Structure

```text
.
├── .github/workflows/
│   └── build-windows-installer.yml   # Builds Windows Inno Setup .exe + .sha256
├── dist-plugin/
│   └── omr-bridge-cli.mjs            # Standalone bundled CLI for MuseScore
├── installer/windows/
│   ├── ScoreBridgeOMR.iss            # Inno Setup script (English default / German)
│   ├── install-scorebridge.ps1       # Hardened HTTPS + SHA-256 + icacls setup
│   └── uninstall-cleanup.ps1         # Removes private runtime and temp folders
├── src/
│   ├── omr/                          # Classical CV OMR & offline OCR modules
│   ├── plugin/omrBridgeCli.ts        # CLI entry point
│   ├── utils/                        # QML generator, MusicXML builder, i18n
│   └── components/                   # Local studio UI components
├── PRD.md                            # Product Requirement Document
└── server.ts                         # Local development server (not shipped in plugin)
```
