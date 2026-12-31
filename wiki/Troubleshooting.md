# Troubleshooting

## App Does Not Open or Windows SmartScreen Warns

Current community builds are **not code-signed** with a commercial certificate. Windows SmartScreen may show *"Windows protected your PC"* on first launch.

1. First verify the file checksum against its `.sha256` file (see **[[Installation]]**).
2. Click **More info → Run anyway** only if the SHA-256 hash matches the release artifact.

## Portable Settings Are Not Saved Next to `ScoreBridgeOMR.exe`

If you extracted `ScoreBridgeOMR-Portable-v3.2.2-x64.zip` into a write-protected folder (for example `C:\Program Files`), ScoreBridge OMR automatically falls back to storing data inside `%LOCALAPPDATA%\ScoreBridgeOMR\data`. Move the extracted folder to a writable location (Desktop, Downloads, or USB drive) and keep the `.portable` marker file beside `ScoreBridgeOMR.exe` for side-by-side storage in `data/`.

## Startup Splash Screen Preview

Developers can inspect the Tauri startup splash window directly by launching with `--splash-preview` (or `SCOREBRIDGE_SPLASH_HOLD=1`).

## "In MuseScore öffnen" Cannot Find MuseScore

1. Open **Settings** in the top-right corner of the breadcrumb bar.
2. Check whether MuseScore was auto-detected.
3. If installed in a custom directory, paste the full path to `MuseScore4.exe` (or `MuseScore3.exe`) into the **MuseScore path** field and save. Note that executable paths inside `Downloads`, `Temp`, or `tmp` and symlinks are blocked for security.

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

Double-click the vertical drag separator on the left edge of the right side panel (or focus it and press `Home`) to reset it to the default **`360 px`**.

## Running the Desktop Runtime Self-Check (`--check`)

When troubleshooting a packaged or locally built Tauri executable:

```powershell
.\ScoreBridgeOMR.exe --check
```

A healthy portable build returns `"ok": true`, `"mode": "tauri-check"`, `"isPortable": true`, `"distReady": true`, `"runtimeConfigReady": true`, `"deu": true`, and `"eng": true`.
