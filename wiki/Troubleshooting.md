# Troubleshooting

## App Does Not Open or Windows SmartScreen Warns

Current community builds are **not code-signed** with a commercial certificate. Windows SmartScreen may show *"Windows protected your PC"* on first launch.

1. First verify the file checksum against its `.sha256` file (see **[[Installation]]**).
2. Click **More info → Run anyway** only if the SHA-256 hash matches the release artifact.

## Portable EXE Settings Are Not Saved Next to the `.exe`

If you placed `ScoreBridgeOMR-Portable-v2.5.1-x64.exe` in a write-protected folder (for example `C:\Program Files`), ScoreBridge OMR automatically falls back to storing `ScoreBridgeOMR-data` inside `%LOCALAPPDATA%\ScoreBridgeOMR\data`. Move the `.exe` to a writable folder (Desktop, Downloads, or USB drive) if you want portable side-by-side storage.

## Portable Startup Banner Appears Before the Main Window

When launching the portable executable, Windows first shows the static `portable-splash.bmp` banner (with an empty progress bar track) while unpacking the bundled files into a temporary directory, followed by the Electron splash window while the local `127.0.0.1` engine starts. Developers can inspect the Electron splash window directly by launching with `--splash-preview` (`Esc` closes it).

## "In MuseScore öffnen" Cannot Find MuseScore

1. Open **Settings** in the top-right corner of the breadcrumb bar.
2. Check whether MuseScore was auto-detected.
3. If installed in a custom directory, paste the full path to `MuseScore4.exe` (or `MuseScore3.exe`) into the **MuseScore path** field and save.

You can always export `.musicxml` directly in Step 15 and open it manually in MuseScore.

## Update Check Reports `404` or No Releases Found

- The update checker queries `https://api.github.com/repos/mic-ra/ScoreBridge-OMR/releases/latest` (with SemVer tag fallback).
- If the repository is **private** or has **no published GitHub Releases / Tags yet**, GitHub returns `404` or an empty list.
- For strictly offline environments, disable **Check automatically on startup** in **[[Settings-and-Updates]]**.

## Chord or Lyric OCR Misses Text or Includes Notes

- In **Step 12 (Akkorde)** and **Step 14 (Liedtext)**, drag the **search band** boundaries tightly around the printed chord or lyric lines so they exclude noteheads, stems, or fingerings.
- Click **Akkorde suchen** or **Liedtext suchen** — the search band confirms automatically so you can inspect and adjust results immediately.
- In **Step 14**, switch the **Language** dropdown (`deu+eng` default, `deu`, or `eng`) to match the song language.

## Right Side Panel Became Too Wide or Narrow

Double-click the vertical drag separator on the left edge of the right step panel (or focus it and press `Home`) to reset it to the default **`360 px`**.

## Running the Desktop Runtime Self-Check (`--check`)

When running from source or troubleshooting a staged bundle:

```bash
SCOREBRIDGE_APP_DIR=dist-electron-app SCOREBRIDGE_TESSDATA_DIR=dist-electron-app/tessdata node dist-electron-app/scorebridge-desktop.mjs --check
```

A healthy staged bundle returns `"ok": true`, `"distReady": true`, `"deu": true`, `"eng": true`, and `"integrity": { "ok": true }`.
