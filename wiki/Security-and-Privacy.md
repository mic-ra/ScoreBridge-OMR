# Security and Privacy

ScoreBridge OMR is designed for **strictly local, offline processing**. No sheet music images, PDFs, lyrics, or exported scores ever leave your computer.

## Desktop Architecture & Isolation

- **Minimal Tauri v2 Capabilities & Strict CSP:** Runs with minimal window permissions (`core:default`, `core:window:default`, `core:window:allow-close`), strict CSP (`'wasm-unsafe-eval'`, `worker-src 'self' blob:`, `object-src 'none'`, `frame-ancestors 'none'`), and single-instance locking.
- **No Local HTTP Server & Zero CDN Calls:** All desktop operations run over Tauri IPC (`window.__TAURI_INTERNALS__.invoke`), locally bundled same-origin `/tesseract/` worker/LSTM WASM core scripts (`workerBlobURL: false`), and a read-only `tessdata://` protocol allowlisted strictly to `deu` and `eng` language files (blocking symlinks and path traversal).
- **Strict External Link Allowlist & Bounds:** Only allowlisted `https://github.com/...` / `githubusercontent.com` links can be opened externally (enforced in both Tauri and browser modes); GitHub update JSON responses are capped at `2 MiB` and instrument-crop RGBA buffers use checked integer math capped at `32 MiB`.

## Safe MuseScore Export & Launch

- MusicXML output is validated before writing (`<= 20 MB`, rejects `<!ENTITY` and internal `<!DOCTYPE ... [` declarations, requires `<score-partwise`/`<score-timewise`).
- Exports are written atomically into the local `exports/` folder inside the app data directory.
- MuseScore executable paths must pass strict allowlist checks (absolute path, no symlinks, no `Downloads`/`Temp`/`tmp` segments, no shell metacharacters) and MuseScore is launched directly via `Command::new` without a shell.

## Packaging & CI Hardening

- GitHub Actions runs cross-manifest version verification (`scripts/check-version-sync.mjs`), pins actions (`checkout`, `setup-node`, `upload-artifact`) to commit SHAs, disables `persist-credentials`, and uses least-privilege `contents: read` permissions.
- Staged portable builds pass `ScoreBridgeOMR.exe --check` before archiving.
- Every built artifact (`.exe` / `.zip`) ships with a verified `.sha256` checksum file.

## External Applications & Bundled Components

- **MuseScore (optional, user-installed):** Used solely when you click **In MuseScore öffnen** in Step 15.
- **GitHub Releases API (optional):** Contacted solely for version checks against `mic-ra/ScoreBridge-OMR` via `reqwest` (`rustls-tls`, 8-second timeout; startup switch defaults to On and can be turned off completely).
- **No Poppler / Audiveris / Electron / System Browser:** External PDF renderers, external OMR suites, and bundled Chromium/Electron runtimes are **not** used.
- **Bundled / Native Runtime Components:** Rust + Tauri v2 (`omr-core`), OS WebView2, `pdfjs-dist` (PDF rasterization), `tesseract.js` + `@tesseract.js-data/deu` + `@tesseract.js-data/eng` (offline OCR), React, Tailwind CSS, and Lucide Icons.

## AI Disclaimer

This application was programmed and iteratively developed using **Google AI Studio**. The desktop application itself executes purely locally using classical computer vision and Tesseract OCR — it requires **no API keys** and sends **no data** to Google AI Studio, cloud LLMs, or external servers.
