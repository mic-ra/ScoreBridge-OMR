# Installation

ScoreBridge OMR runs as a standalone **Windows x64 desktop application** inside its own native window. You do **not** need Microsoft Edge, Chrome, Node.js, Poppler, or administrator privileges.

## Choose Your Package

Both packages are built by GitHub Actions (`.github/workflows/build-windows-installer.yml`) and attached to Releases / Workflow Artifacts:

| Package | File Name | Best For | Where Data Is Stored |
| :--- | :--- | :--- | :--- |
| **Portable EXE** | `ScoreBridgeOMR-Portable-v2.5.1-x64.exe` | Running immediately from Desktop, Downloads, or USB drive with zero installation | `ScoreBridgeOMR-data/` next to the `.exe` *(falls back to `%LOCALAPPDATA%\ScoreBridgeOMR\data` if read-only)* |
| **Setup Installer** | `ScoreBridgeOMR-Setup-v2.5.1-x64.exe` | Start Menu / Desktop shortcuts and standard per-user uninstall | `%LOCALAPPDATA%\ScoreBridgeOMR\data` |

Both executables bundle Chromium (via Electron), Node.js, the 15-step workbench UI, the local `127.0.0.1` backend (`scorebridge-desktop.mjs`), and offline Tesseract language data (`deu` and `eng`).

## Option A: Portable EXE (No Installation)

1. Download **`ScoreBridgeOMR-Portable-v2.5.1-x64.exe`** from [Releases](https://github.com/mic-ra/ScoreBridge-OMR/releases) or from the `ScoreBridgeOMR-Windows-Portable` artifact in [Actions](https://github.com/mic-ra/ScoreBridge-OMR/actions).
2. Double-click the `.exe` file. While extracting the portable bundle, Windows displays a static branded banner (`portable-splash.bmp`), followed by the Electron startup splash screen with live initialization progress.
3. ScoreBridge OMR opens directly in its own native window titled **`ScoreBridge OMR - 2.5.1`**.

## Option B: Windows Setup Installer (Per-User)

1. Download **`ScoreBridgeOMR-Setup-v2.5.1-x64.exe`** from [Releases](https://github.com/mic-ra/ScoreBridge-OMR/releases) or from the `ScoreBridgeOMR-Windows-Installer` artifact in [Actions](https://github.com/mic-ra/ScoreBridge-OMR/actions).
2. Run the installer (no admin rights required).
3. Choose **English** or **Deutsch** in the setup dialog and finish the wizard.
4. Launch **ScoreBridge OMR** from the Start Menu or Desktop shortcut.

## Verify SHA-256 Checksums

Each release artifact ships with a matching `.sha256` file. Verify integrity in PowerShell before launching:

```powershell
Get-FileHash -Algorithm SHA256 .\ScoreBridgeOMR-Portable-v2.5.1-x64.exe
Get-Content .\ScoreBridgeOMR-Portable-v2.5.1-x64.exe.sha256
```

Compare the two hashes; they must match identically.

## Optional: MuseScore Integration

ScoreBridge OMR and `.musicxml` export work completely without MuseScore. If you want to use the **In MuseScore öffnen** button in Step 15, install **MuseScore 4.4+** (or 3.6). The app detects standard installation paths automatically, and you can also override the executable path in **[[Settings-and-Updates]]**.

## Building Packages Yourself

To build the Electron bundle locally (requires Node.js 22+):

```bash
npm install --legacy-peer-deps
npm run build:desktop
SCOREBRIDGE_APP_DIR=dist-electron-app SCOREBRIDGE_TESSDATA_DIR=dist-electron-app/tessdata node dist-electron-app/scorebridge-desktop.mjs --check
```

To package Windows `.exe` binaries (`dist-installer/`):

```bash
npm run build:win
```

On GitHub, **Build Windows Installer & Portable** runs automatically on every push to `main`, on `v*` version tags (for example `v2.5.1`), or when triggered manually under **Actions**.
