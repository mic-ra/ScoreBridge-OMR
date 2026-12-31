# ScoreBridge OMR Wiki

Welcome to the documentation for **ScoreBridge OMR** (`v3.2.2`) — a native, 100% offline **Optical Music Recognition (OMR)** desktop application built with **Rust + Tauri v2**.

ScoreBridge OMR converts printed or scanned sheet music (`PNG`, `JPG`, `JPEG`, `WEBP`, and multi-page `PDF`) into standard **MusicXML 4.0** using a **semi-automatic, guided 15-step workflow**. Every step lets you verify and correct detections directly on the score before the next step runs, with no cloud APIs, AI model services, or internet connection required.

## Quick Navigation

- **[[Installation]]** — Portable ZIP, Windows NSIS Setup Installer, SHA-256 verification, and local builds.
- **[[15-Step-Workflow]]** — Step-by-step guide from upload to MusicXML 4.0 export and MuseScore launch.
- **[[Interface-and-Shortcuts]]** — Full-viewport workbench, resizable side panel, 5-color overlay legend, and keyboard shortcuts.
- **[[Settings-and-Updates]]** — UI language, MuseScore path configuration, and GitHub update checks.
- **[[Security-and-Privacy]]** — Offline architecture, Tauri v2 isolation, external components, and AI disclaimer.
- **[[Troubleshooting]]** — Solutions for common setup, OCR, MuseScore, and update-check issues.
- **[[Developer-and-Wiki-Sync]]** — Local scripts, Tauri IPC overview, release process, and automatic wiki sync.

## At a Glance

| Property | Value |
| :--- | :--- |
| **Current Version** | `3.2.2` |
| **Runtime** | Native **Rust + Tauri v2** desktop window (OS WebView2, no Electron/browser bundle) |
| **OMR Engine** | Native Rust classical CV (`omr-core`) + offline `tesseract.js` (`deu` & `eng` via `tessdata://`) |
| **Input Formats** | `PNG`, `JPG`, `JPEG`, `WEBP`, multi-page `PDF` (via bundled `pdfjs-dist`) |
| **Output Format** | MusicXML 4.0 (`score-partwise`) + optional one-click launch in MuseScore |
| **External PDF/OMR Tools** | None required (no Poppler, no Audiveris, no Chrome/Edge) |
| **Default UI Language** | English (switchable to Deutsch in Settings) |
| **Update Repository** | [`mic-ra/ScoreBridge-OMR`](https://github.com/mic-ra/ScoreBridge-OMR) (optional; auto-check switch defaults to On) |
