# ScoreBridge OMR — Step-by-Step Rust & Tauri Migration Plan

**Target Architecture:** React UI Preserved (`src/`) + Rust OMR Core (`omr-core` → WebAssembly & Native) + Tauri v2 Desktop Shell  
**Baseline Version:** `v2.5.1` (Electron + Node.js/Express + TypeScript OMR/OCR)  
**Primary Principle:** **Zero UI rewrite.** All React components (`src/components/*`), Canvas editors (`GuidedOverlayCanvas.tsx`), score rendering (`SheetMusicSvg.tsx`), MusicXML 4.0 builder (`musicXmlBuilder.ts`), audio playback (`audioPlayer.ts`), PDF rasterization (`pdfRasterizer.ts`), i18n (`i18n.ts`), and domain types (`src/types/omr.ts`) remain intact.  
**Execution Model:** Each **Increment (`1`–`8`)** in this plan maps **1:1** to one self-contained prompt / commit on a dedicated feature branch (e.g. `feat/rust-migration`) with a clear verification gate.

> **Environment Note:** Standard Node.js (`tsc`, `vite`, `esbuild`) runs directly inside this workspace, whereas Rust (`cargo`, `wasm-pack`, Tauri Windows bundler) is verified via GitHub Actions CI (or a local Rust environment) after pushing each increment.

---

## 1. Decision Gates: When to Trigger Each Phase

Do **not** migrate prematurely. Only execute a phase when measurable thresholds are hit:

| Phase | Trigger Thresholds | Increments | Expected Impact |
| :--- | :--- | :--- | :--- |
| **Phase 1: Rust → WebAssembly OMR Core** | Full-page OMR runtime consistently exceeds **4–8 s** on 300 DPI multi-staff/choral pages, or image memory spikes during multi-page PDF batching. | **Increments 1–5** | **3×–10× faster CV steps**, zero GC pauses, deterministic fixed-memory buffers; runs identically in Electron, Tauri, and browser dev mode. |
| **Phase 2: Electron → Tauri v2 Desktop Shell** | Portable/Installer `.exe` size (~80–120 MB+), portable SFX unpacking delay (`portable-splash.bmp`), or Electron/Node memory footprint becomes unacceptable for users. | **Increments 6–8** | **Installer drops to ~15–25 MB** (including `deu`/`eng` `tessdata`), **instant launch (< 0.5 s)**, **no SFX extraction**, lower RAM usage. |

---

## 2. Current Codebase Inventory & Decoupling Map

### Modules That Stay 100% Unchanged (Frontend)
- `src/components/*.tsx` (`OmrScannerView`, `GuidedOmrWorkspace`, `GuidedOverlayCanvas`, `ConfirmedScoreWorkspace`, `SheetMusicSvg`, `AutoDetectProgressModal`, `SidePanelResizeHandle`, `StaffGroupList`, `InstrumentCombobox`, `LanguageFlagDropdown`)
- `src/utils/guidedScoreBuilder.ts`, `src/utils/musicXmlBuilder.ts`, `src/utils/audioPlayer.ts`
- `src/utils/chordSymbolParser.ts`, `src/utils/lyricSyllableParser.ts`
- `src/utils/pdfRasterizer.ts`, `src/utils/sampleSheets.ts`, `src/utils/i18n.ts`
- `src/context/UiLanguageContext.tsx`, `src/types/omr.ts`

### Modules Targeted for Replacement / Abstraction
- **Phase 1 (Compute Core):**
  - `src/omr/guidedClassicalOmr.ts` (7,172 LOC — Sauvola binarization, deskew, session cache, steps 2–11 CV detectors)
  - `src/omr/classicalOmr.ts` (1,600 LOC — single-shot offline CV pipeline)
  - Crop/mask preparation inside `instrumentNameOcr.ts`, `chordSymbolOcr.ts`, and `lyricOcr.ts`
- **Phase 2 (Desktop Shell & Local API):**
  - `electron/main.ts` & `electron/preload.ts` (window lifecycle, splash window, portable/installed data resolution, external GitHub link guard)
  - `server.ts` (`/api/health`, `/api/desktop/status`, `/api/desktop/heartbeat`, `/api/desktop/settings`, `/api/desktop/check-updates`, `/api/desktop/open-in-musescore`, `/api/omr/*`, `--check` integrity mode)
  - `src/utils/githubUpdateChecker.ts` (migrated to Rust HTTP client in Tauri; shared semantics)
  - `scripts/prepare-electron-app.mjs`, `scripts/build-electron-win.mjs`, `electron-builder.yml`
- **Transport Call Sites to Abstract Once (19 `fetch()` calls across 4 files):**
  - `src/App.tsx` (`/api/desktop/status`, `/api/desktop/heartbeat`, `/api/desktop/settings`, `/api/desktop/check-updates`)
  - `src/components/OmrScannerView.tsx` (`/api/omr/guided/init`)
  - `src/components/GuidedOmrWorkspace.tsx` (`/api/omr/guided/step`, `/api/omr/guided/detect-instruments`, `/api/omr/guided/harmonies`, `/api/omr/guided/lyric-bands`, `/api/omr/guided/lyrics`)
  - `src/components/ConfirmedScoreWorkspace.tsx` (`/api/desktop/open-in-musescore`)

---

## 3. Phase 1 — Offload Classical CV Core to Rust (`omr-core` + `omr-wasm`)

### Increment 1: Golden-Master Benchmarks & Parity Snapshots (Pure TypeScript)
- **Scope:**
  1. Add a deterministic benchmark & snapshot script (`scripts/omr-benchmark.mjs`) covering the bundled sample sheets (*Ode to Joy*, *Minuet in G Major*) and representative 300 DPI multi-page PDF rasterizations.
  2. Capture baseline JSON outputs for every step (`staves`, `barlines`, `clefs`, `keyBoxes`, `timeSignatures`, `noteheads`, `ledgerLines`, `beamSpans`, `beams`, `rests`, `arcs`, `accidentals`, `lyric-bands`) alongside per-step wall-clock timings and payload sizes.
- **Verification Gate:** `npm run lint`, `npm run build`, and baseline snapshot run succeed cleanly in Node.js with zero changes to app behavior.

### Increment 2: Rust Workspace (`omr-core` + `omr-wasm`), Binary Interface & Preprocessing
- **Scope:**
  1. Initialize a Cargo workspace under `rust/`:
     - `rust/crates/omr-core/`: **Pure, platform-independent Rust** (no Node, browser, Electron, or Tauri imports). Accepts raw pixels/bytes + typed structs and outputs `serde`-serialized structs matching `src/types/omr.ts`. Reused natively by Tauri in Phase 2 with zero code duplication.
     - `rust/crates/omr-wasm/`: Thin `wasm-bindgen` wrapper exposing `omr-core` to JavaScript/TypeScript.
  2. Define the binary-friendly session interface (`src/omr/rustOmrAdapter.ts`), keeping `SESSION_CACHE` binary raster buffers (`bin: Uint8Array`, `width`, `height`, LRU max `8`) inside Rust/WASM to avoid repeated Base64 PNG round-trips.
  3. Port image decoding & preprocessing (`decodeImageBuffer` bounds checks: max `12000 px`, `40 MP`, `25 MB`; `normalizeResolution`; grayscale conversion; Sauvola local-adaptive binarization; deskew angle estimation) into `rust/crates/omr-core/src/preprocess.rs`.
  4. Add a CI workflow check (or job) installing `rustup` (`wasm32-unknown-unknown`) + `wasm-pack` and running `cargo test` + `wasm-pack build`.
- **Verification Gate:** `cargo test` & `wasm-pack build` pass in CI; ≥ 99.9% binary pixel parity and identical normalized dimensions against Increment 1 snapshots.

### Increment 3: Port Guided Geometry Steps 2–6 (`staves`, `barlines`, `clefs`, `keySignatures`, `timeSignatures`)
- **Scope:**
  1. Port horizontal/vertical projection profiles, staff-gap/thickness estimation, and accolade barline grouping (`staves`, `barlines`).
  2. Port header bounding boxes, clef classification, key-signature accidental clustering, and time-signature digit/symbol matching (`clefs`, `keySignatures`, `timeSignatures`).
  3. Wire steps 2–6 via `src/omr/rustOmrAdapter.ts` behind a parity comparison test against Increment 1 fixtures.
- **Verification Gate:** `cargo test`, `npm run lint`, and structural JSON parity verified against Increment 1 snapshots for Steps 2–6.

### Increment 4: Port Noteheads, Ledger Lines, Beams, Durations & Rests (Guided Steps 7–9)
- **Scope:**
  1. Port `noteheads`, `ledgerLines`, and `beamSpans` into `omr-core` — including template/CC scoring, stacked hollow-notehead chord separation (filtering hollow and sandwiched filled phantom candidates before NMS), and ledger-line pre-pass with wing validation.
  2. Port `stems`, `beams`, `dots`, and `rests` — including straightness/curvature beam validation, stem direction sync, flag-to-beam grouping, augmentation dot pairing, and mask-aware rest detection.
  3. Keep this isolated in its own increment so edge cases on dense polyphonic and beamed passages receive dedicated regression testing.
- **Verification Gate:** `cargo test`, `npm run lint`, and strict parity on stacked chords, beams, dots, and rests against Increment 1 fixtures.

### Increment 5: Port Ties/Slurs, Accidentals, Lyric Bands (Steps 10–14), Worker Execution & TS CV Cleanup
- **Scope:**
  1. Port bottom-up quadratic curve fitting (`arcs` in Step 10), local accidentals (`accidentals` in Step 11), `detectLyricBandsAndRowsForSystems` (Step 14 search bands), and consolidate `classicalOmr.ts` onto `omr-core`.
  2. Run `omr-wasm` inside a **dedicated Node Worker Thread / Web Worker** so long PDFs never block UI rendering or Express responsiveness, and wire `wasm-pack build` into `npm run build` / `npm run build:desktop`.
  3. Remove the superseded TypeScript CV implementations in `src/omr/guidedClassicalOmr.ts` and `src/omr/classicalOmr.ts` once parity & speedups pass (no parallel legacy CV code).
- **Verification Gate:** All 15 steps pass end-to-end parity & benchmark targets (measurable speedup vs. Increment 1), `npm run lint` + `npm run build:desktop` + CI green.

---

## 4. Phase 2 — Replace Electron + Express Shell with Tauri v2 (Rust)

*(Start Phase 2 only after Phase 1 is stable on `main` or merged.)*

### Increment 6: `desktopBridge.ts` Abstraction & `src-tauri/` App Shell (`paths`, `config`, Splash, `--check`)
- **Scope:**
  1. Create `src/services/desktopBridge.ts` encapsulating all 11 backend operations and replace the 19 direct `fetch('/api/...')` calls across `src/App.tsx`, `src/components/OmrScannerView.tsx`, `src/components/GuidedOmrWorkspace.tsx`, and `src/components/ConfirmedScoreWorkspace.tsx`:
     - **Web / Dev Adapter:** Continues calling `/api/*` so `npm run dev` works unchanged in any browser.
     - **Tauri IPC Adapter:** Uses `@tauri-apps/api/core` `invoke(...)` when `window.__TAURI_INTERNALS__` is present.
  2. Initialize `src-tauri/` (`Cargo.toml`, `tauri.conf.json`, `capabilities/default.json`, `build.rs`) pointing `frontendDist` to `../dist` and `devUrl` to `http://localhost:3000`, reusing `electron-resources/icon.ico` / `icon.png`, window geometry (`1440×920`, min `1024×680`, title `ScoreBridge OMR - <version>`), and strict CSP (`'wasm-unsafe-eval'`, `object-src 'none'`, `frame-ancestors 'none'`).
  3. Implement core Rust modules in `src-tauri/src/`:
     - Single-instance lock (`tauri-plugin-single-instance`) and external URL allowlist (`https://github.com/...`).
     - Splash window reusing `src/shared/splashScreen.ts` styling + `--splash-preview` / `SCOREBRIDGE_SPLASH_HOLD=1`.
     - Portable vs. installed directory resolution (`paths.rs`: `.portable` marker / `ScoreBridgeOMR-data/` next to EXE with `%LOCALAPPDATA%\ScoreBridgeOMR\data` fallback).
     - Atomic `runtime-config.json` read/write (`config.rs`: `uiLanguage`, `musescorePath`, `autoCheckUpdates`).
     - Pre-GUI `--check` CLI flag outputting the JSON runtime/tessdata health report.
- **Verification Gate:** `npm run dev` & `npm run lint` still pass cleanly; `cargo check` / `cargo test` for `src-tauri/` passes in CI.

### Increment 7: Desktop Commands (`musescore`, `updater`) & Native `omr-core` + Offline OCR
- **Scope:**
  1. Port MuseScore detection, MusicXML 4.0 validation (`<= 20 MB`, reject `<!ENTITY` and internal `<!DOCTYPE ... [`, require `<score-partwise`/`<score-timewise`), atomic export writes to `exports/`, executable allowlist checks (`no symlinks`, no `Downloads`/`Temp`), and direct `Command::new` spawn (no shell) into `src-tauri/src/commands/musescore.rs`.
  2. Port the fixed-repo GitHub Update Checker (`mic-ra/ScoreBridge-OMR`, `/releases/latest` + SemVer tag fallback, 8 s timeout, HTTPS GitHub host allowlist) via `reqwest` (`rustls-tls`) into `src-tauri/src/commands/updater.rs`.
  3. Link `omr-core` directly into `src-tauri/Cargo.toml` (`tauri::async_runtime::spawn_blocking`) so Tauri executes CV natively without WASM serialization overhead.
  4. Connect offline Tesseract OCR (`deu.traineddata.gz` & `eng.traineddata.gz`):
     - **Default (Zero C++ Build Risk):** Run crop masking in Rust `omr-core` and execute `tesseract.js` in a WebView Web Worker reading the bundled `tessdata/` resources.
     - *(Optional Follow-Up)* Native `tesseract-rs` / `leptess` static linking via `vcpkg` if eliminating `tesseract.js` completely justifies extra CI complexity.
- **Verification Gate:** All 15 steps (including PDFs, instrument/chord/lyric OCR, MusicXML export, MuseScore launch, settings, and update checks) run natively inside Tauri without Express.

### Increment 8: Windows Tauri CI Packaging (`.exe` + `.sha256`), Cutover, Electron Cleanup & Docs Sync
- **Scope:**
  1. Update `.github/workflows/build-windows-installer.yml` to build the Tauri NSIS Setup (`ScoreBridgeOMR-Setup-v<version>-x64.exe`, `en_US`/`de_DE`, per-user) and Portable package (`ScoreBridgeOMR-Portable-v<version>-x64.exe`) with Rust/Cargo caching, single version consistency check (`package.json` = `Cargo.toml` = `tauri.conf.json` = `v*` tag), `--check` verification, and `.sha256` checksum files.
  2. Verify clean installation, launch, WebView2 availability, portable data persistence, and uninstall on Windows 10/11.
  3. Remove superseded Electron & Node server packaging files (`electron/`, `electron-builder.yml`, `scripts/prepare-electron-app.mjs`, `scripts/build-electron-win.mjs`, and unused Electron/Express npm packages) — no parallel legacy desktop runtime.
  4. Update `PRD.md`, `README.md`, `wiki/`, and `.aistudio/Build Release Guide/github-release-guide.md`.
- **Verification Gate:** Green Windows CI artifacts (`Setup` + `Portable` + `.sha256`), `--check` passing on staged build, zero broken doc links or legacy Electron references.

---

## 5. Risk Register & Mitigations

| Risk | Likelihood | Mitigation |
| :--- | :--- | :--- |
| **Subtle CV behavior drift** during TS → Rust port (off-by-1 rounding in projection/bounding boxes) | High | Lock deterministic snapshots in **Increment 1**; port step-by-step (**Increments 2–5**) and assert parity before switching defaults. |
| **Static Tesseract + Leptonica C++ build failures** on Windows CI | Medium (only if native `tesseract-rs` chosen) | Keep `tesseract.js` Web Worker + bundled `traineddata.gz` + Rust crop masking in **Increment 7**, leaving pure-Rust OCR as an optional later upgrade. |
| **Windows SmartScreen warnings** on unsigned Rust/Tauri `.exe` | High (same as Electron) | Preserve `.sha256` checksum generation and PowerShell verification instructions in `README.md` and `wiki/Installation.md`. |
| **Version mismatch across manifests** (`package.json`, `Cargo.toml`, `tauri.conf.json`) | Medium | Enforce a single CI pre-flight check verifying all manifest versions match both `package.json` and any `v*` Git tag. |

---

## 6. Execution Checklist (1:1 Mapping to Increments 1–8)

1. [x] **Increment 1:** Capture golden-master benchmarks & JSON snapshots (`scripts/omr-benchmark.mjs`).
2. [x] **Increment 2:** Create `rust/crates/omr-core` + `omr-wasm`, binary session interface, preprocessing & Rust CI job.
3. [x] **Increment 3:** Port guided geometry Steps 2–6 (`staves`, `barlines`, `clefs`, `keySignatures`, `timeSignatures`) + parity check.
4. [x] **Increment 4:** Port Steps 7–9 (`noteheads`, `ledgerLines`, `beamSpans`, `stems`/`beams`, `dots`, `rests`) + parity check.
5. [x] **Increment 5:** Port Steps 10–14 (`arcs`, `accidentals`, `lyric-bands`) + `classicalOmr.ts`, worker execution & runtime wiring *(CI green! Legacy TS CV modules remain as fallback only for environments without a built `pkg-omr-wasm/` until Phase 2 Tauri links `omr-core` natively)*.
6. [x] **Increment 6:** Add `src/services/desktopBridge.ts` & scaffold `src-tauri/` shell (`paths`, `config`, splash, `--check`) *(CI green!)*.
7. [x] **Increment 7:** Port MuseScore launcher, GitHub updater & connect native `omr-core` + offline OCR in Tauri *(CI green!)*.
8. [x] **Increment 8:** Switch Windows CI packaging to Tauri (`Setup` + `Portable` + `.sha256`), verify cutover, remove Electron artifacts & sync docs *(implemented; pending CI check)*.
