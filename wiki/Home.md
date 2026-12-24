# ScoreBridge OMR Wiki

Welcome to the documentation for **ScoreBridge OMR** (`v2.4.0`) — a native, 100% offline **Optical Music Recognition (OMR)** desktop application powered by Electron.

ScoreBridge OMR converts printed or scanned sheet music (`PNG`, `JPG`, `JPEG`, `WEBP`, and multi-page `PDF`) into standard **MusicXML 4.0** using a **semi-automatic, guided 15-step workflow**. Every step lets you verify and correct detections directly on the score before the next step runs, with no cloud APIs, AI model services, or internet connection required.

## Quick Navigation

- **[[Installation]]** — Portable `.exe`, Windows Setup Installer, SHA-256 verification, and local builds.
- **[[15-Step-Workflow]]** — Step-by-step guide from upload to MusicXML 4.0 export and MuseScore launch.
- **[[Interface-and-Shortcuts]]** — Full-viewport workbench, resizable side panel, 5-color overlay legend, and keyboard shortcuts.
- **[[Settings-and-Updates]]** — UI language, MuseScore path configuration, and GitHub update checks.
- **[[Security-and-Privacy]]** — Offline architecture, Electron isolation, external components, and AI disclaimer.
- **[[Troubleshooting]]** — Solutions for common setup, OCR, MuseScore, and update-check issues.
- **[[Developer-and-Wiki-Sync]]** — Local scripts, embedded `127.0.0.1` API overview, release process, and automatic wiki sync.

## At a Glance

| Property | Value |
| :--- | :--- |
| **Current Version** | `2.4.0` |
| **Runtime** | Native Electron desktop window (no system browser required) |
| **OMR Engine** | Classical computer vision + bundled offline `tesseract.js` (`deu` & `eng`) |
| **Input Formats** | `PNG`, `JPG`, `JPEG`, `WEBP`, multi-page `PDF` (via bundled `pdfjs-dist`) |
| **Output Format** | MusicXML 4.0 (`score-partwise`) + optional one-click launch in MuseScore |
| **External PDF/OMR Tools** | None required (no Poppler, no Audiveris, no Chrome/Edge) |
| **Default UI Language** | English (switchable to Deutsch in Settings) |
| **Update Repository** | [`mic-ra/ScoreBridge-OMR`](https://github.com/mic-ra/ScoreBridge-OMR) (optional; auto-check switch defaults to On) |
