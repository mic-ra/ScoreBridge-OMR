# Security and Privacy

ScoreBridge OMR is designed for **strictly local, offline processing**. No sheet music images, PDFs, lyrics, or exported scores ever leave your computer.

## Desktop Architecture & Isolation

- **Isolated Electron Window:** Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- **Localhost-Only Backend:** In desktop mode, the embedded server binds strictly to `127.0.0.1` on an ephemeral free port (`--port=0`), validates `Host` and `Origin` headers, and shuts down automatically when the window closes.
- **Strict External Link Allowlist:** The Electron main process blocks navigation away from `127.0.0.1` and only opens allowlisted `https://github.com/...` / `githubusercontent.com` links externally.

## Safe MuseScore Export & Launch

- MusicXML output is checked before writing (`<= 20 MB`, rejects `<!ENTITY` and internal `<!DOCTYPE ... [` declarations).
- Exports are written safely into the local `exports/` folder inside the app data directory.
- MuseScore is launched directly via `shell: false` (no command-line shell interpolation).

## Packaging & CI Hardening

- GitHub Actions runs `npm install --legacy-peer-deps --ignore-scripts --no-audit --no-fund`.
- `scripts/prepare-electron-app.mjs` generates `manifest.sha256` covering staged runtime files, verified during `--check`.
- Every built `.exe` ships with a matching `.exe.sha256` checksum file.

## External Applications & Bundled Components

- **MuseScore (optional, user-installed):** Used solely when you click **In MuseScore öffnen** in Step 15.
- **GitHub Releases API (optional):** Contacted solely for version checks against `mic-ra/ScoreBridge-OMR` (startup switch defaults to On and can be turned off completely).
- **No Poppler / Audiveris / System Browser:** External PDF renderers, external OMR suites, and system browsers (Edge/Chrome) are **not** used.
- **Bundled Runtime Libraries:** Electron, Node.js/Express, `pdfjs-dist` (PDF rasterization), `tesseract.js` + `@tesseract.js-data/deu` + `@tesseract.js-data/eng` (offline OCR), `pngjs`, `jpeg-js`, React, Tailwind CSS, and Lucide Icons.

## AI Disclaimer

This application was programmed and iteratively developed using **Google AI Studio**. The desktop application itself executes purely locally using classical computer vision and Tesseract OCR — it requires **no API keys** and sends **no data** to Google AI Studio, cloud LLMs, or external servers.
