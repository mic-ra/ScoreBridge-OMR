# Installation

ScoreBridge OMR runs as a standalone **Windows x64 desktop application** inside its own native **Tauri v2** window (using Windows WebView2). You do **not** need Microsoft Edge, Chrome, Node.js, Poppler, or administrator privileges.

## Choose Your Package

Both packages are built by GitHub Actions (`.github/workflows/build-windows-installer.yml`) and attached to Releases / Workflow Artifacts:

| Package | File Name | Best For | Where Data Is Stored |
| :--- | :--- | :--- | :--- |
| **Portable ZIP** | `ScoreBridgeOMR-Portable-v2.5.1-x64.zip` | Extracting anywhere and running immediately with zero installation and zero unpack delay | `data/` next to `ScoreBridgeOMR.exe` *(enabled by `.portable` marker; falls back to `%LOCALAPPDATA%\ScoreBridgeOMR\data` if read-only)* |
| **Setup Installer** | `ScoreBridgeOMR-Setup-v2.5.1-x64.exe` | Start Menu / Desktop shortcuts and standard per-user uninstall | `%LOCALAPPDATA%\ScoreBridgeOMR\data` |

Both packages contain the native Rust/Tauri v2 binary (with the React workbench and `omr-core` CV engine compiled in) plus bundled offline Tesseract language data (`deu.traineddata.gz` and `eng.traineddata.gz`).

## Option A: Portable Archive (No Installation)

1. Download **`ScoreBridgeOMR-Portable-v2.5.1-x64.zip`** from [Releases](https://github.com/mic-ra/ScoreBridge-OMR/releases) or from the `ScoreBridgeOMR-Windows-Portable` artifact in [Actions](https://github.com/mic-ra/ScoreBridge-OMR/actions).
2. Extract the ZIP to any writable folder (Desktop, Downloads, or USB drive).
3. Double-click **`ScoreBridgeOMR.exe`** — ScoreBridge OMR shows its branded startup splash screen and opens directly in its own native window titled **`ScoreBridge OMR - 2.5.1`**.

## Option B: Windows Setup Installer (Per-User)

1. Download **`ScoreBridgeOMR-Setup-v2.5.1-x64.exe`** from [Releases](https://github.com/mic-ra/ScoreBridge-OMR/releases) or from the `ScoreBridgeOMR-Windows-Installer` artifact in [Actions](https://github.com/mic-ra/ScoreBridge-OMR/actions).
2. Run the installer (no admin rights required).
3. Choose **English** or **German** in the NSIS setup dialog and finish the wizard.
4. Launch **ScoreBridge OMR** from the Start Menu or Desktop shortcut.

## Verify SHA-256 Checksums

Each release artifact ships with a matching `.sha256` file. Verify integrity in PowerShell before launching:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Setup-v2.5.1-x64.exe
Get-Content .\ScoreBridgeOMR-Setup-v2.5.1-x64.exe.sha256
```

Compare the two hashes; they must match identically.

## Optional: MuseScore Integration

ScoreBridge OMR and `.musicxml` export work completely without MuseScore. If you want to use the **In MuseScore öffnen** button in Step 15, install **MuseScore 4.4+** (or 3.6). The app detects standard installation paths automatically, and you can also override the executable path in **[[Settings-and-Updates]]**.

## Building Packages Yourself

To prepare resources and build the Tauri v2 desktop app locally (requires Node.js 22+ and Rust stable toolchain):

```bash
npm install --legacy-peer-deps
npm run check:version
npm run prepare:tauri-resources
npm run build:tauri
```

Run the self-test on the compiled executable:

```powershell
.\src-tauri\target\release\scorebridge-omr.exe --check
```

On GitHub, **Build Windows Installer & Portable** runs automatically on every push to `main`, on `v*` version tags (for example `v2.5.1`), or when triggered manually under **Actions**.
