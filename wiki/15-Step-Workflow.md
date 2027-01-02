# 15-Step Workflow

ScoreBridge OMR uses a **semi-automatic, guided 15-step workflow**. Each detection step builds on your confirmed corrections from earlier steps, preventing cascading recognition errors.

You can switch steps anytime via the full-width **breadcrumb bar** at the top, advance manually via **`← Back` / `Next →`** pinned to the bottom of the right side panel, or use the **Auto-detection bar** directly above them to run multiple steps automatically up to any target step.

---

## Step Overview

| Step | Breadcrumb | What You Check & Edit |
| :---: | :--- | :--- |
| **1** | **Upload** | Load a score image (`PNG`, `JPG`, `JPEG`, `WEBP`), a **multi-page PDF** (pick any page), or a bundled sample sheet. Upload and **Active Source** preview panels share equal 50/50 width and expand vertically to fill wide windows. |
| **2** | **Staves** | Drag whole selected staves (`V`) or adjust start/end handles, add staves with a compact proportional `+` preview, set grouping (**Single**, **`\| System`**, **`[ Bracket`**, **`{ Brace`**) & **Accolade / Track / Voices (`1`–`4`)** synced automatically by notation rules, and edit **Instrument**, abbreviations, and localized **Transposition** (`EN`/`DE`). |
| **3** | **Barlines** | Move barlines along staves, switch types via the 5-icon symbol bar (single, double, final, repeat start/end), and drag aligned accolade barlines together *(hold `Alt` to detach a single barline)*. |
| **4** | **Clefs** | Assign or correct **Treble (G)**, **Bass (F)**, or **Alto (C)** clefs per staff or across selected staves. Confirmed clefs are masked out before note/rest detection. |
| **5** | **Key** | Verify key signatures (`-7`♭ to `+7`♯) per staff and drag the left/right mask boundaries so key-signature accidentals are never misread as notes. |
| **6** | **Time** | Confirm time signatures (including mid-score meter changes and common/cut time), adjust numerator with `Alt+↑`/`Alt+↓`, or add missing time signatures with the **`+`** tool. Confirmed headers are masked out before Step 7. |
| **7** | **Noteheads** | Runs ledger-line and beam pre-passes, separates stacked hollow noteheads (thirds/chords) cleanly, and lets you move/add/delete noteheads. Toggle or erase highlighted ledger lines and beams via the compact **Highlight** button groups. |
| **8** | **Durations** | Check filled/hollow note detection, **durations (`1/1`–`1/64`)**, **dots (`0·` / `1·` / `2·`)**, **re-synced beams**, stem directions, **voices `1`–`4`**, and the **Measure checklist** directly above the **Highlight** button groups. |
| **9** | **Rests** | Verify detected rests and their dots (`1/1`–`1/64`), with the **Measure checklist** directly above the **Highlight** button groups. Dotted noteheads remain masked to avoid false rest detections. |
| **10** | **Ties/Slurs** | Bottom-up quadratic curve detection for ties and slurs (bridging stems, beams, and barlines). Drag curve handles to reshape, or in **`+`** mode click/drag across notes. |
| **11** | **Accidentals** | Review local note-level accidentals (`♯`, `♭`, `♮`) without altering the system key signature from Step 5. |
| **12** | **Chords** *(optional)* | Run offline 2D OCR for chord symbols (`Auto`, German `H`/`B`, or English `B`/`Bb`), including parenthesized chords like `(Gm)`. Drag chord chips in X/Y, navigate with `Alt+←`/`Alt+→` (or **Prev / Next**), move the selected chord to the next/previous note with `Alt+↑`/`Alt+↓` (or **Prev note / Next note**), and double-click or press `F2` to edit inline with text pre-selected. |
| **13** | **Verify** | Measure-by-measure & voice-by-voice review matrix. Filter or highlight voices `1`–`4`, check beat-count badges, and jump straight into clef, key, meter, or chord corrections. |
| **14** | **Lyrics** *(optional)* | Offline multi-verse lyrics OCR (`deu+eng` default, `deu`, or `eng`). Edit syllables inline in the note-slot table (press `-` to hyphenate and jump to the next note) or edit full verse text using the numbered tabs (`1`, `2`, `3`, …) in the right panel (`Ctrl+Enter` to apply). |
| **15** | **Score** | Inspect the multi-part SVG score preview, play back audio (with transposition and per-part Mute/Solo), export **MusicXML 4.0 (`.musicxml`)**, click **In MuseScore öffnen**, or pick the next page of a multi-page PDF. |

---

## Resumable Auto-Detection (Steps 1–15)

Above **`← Back` / `Next →`** in every step, a unified button group combines the **target-step dropdown** (left, defaulting to `15. Score`) with **Full auto-detection** / **Auto** (right):

- **From Step 1:** Initializes the sheet and runs all detection steps automatically up to the chosen target step (Steps `1–15`).
- **From Step 2 onward:** Resumes directly after the **currently active step** while keeping your confirmed edits intact (for example, starting from Step 4 with target Step 8 runs only Steps `5–8`). Already completed steps are checked off (`✓`) and disabled in the dropdown, and switching to another step automatically resets the target selector back to the final step (`15. Score`).

## Highlight Controls (Steps 7–13)

From **Step 7 (Noteheads)** through **Step 13 (Verify)**, the bottom of the right panel displays a compact **Highlight** card with two split button groups for **Ledger lines** and **Beams** — click the label to toggle visibility on the canvas, or click the attached red eraser icon to remove misplaced ledger lines or beams on click before later steps run.

---

## Automatic Search-Band Confirmation (Steps 12 & 14)

In **Step 12 (Akkorde)** and **Step 14 (Liedtext)**, the search-band adjustment mode starts active so you can drag or resize where OCR looks for chords or lyrics above/below each staff.

- When you click **Akkorde suchen** (Step 12) or **Liedtext suchen** (Step 14), the active search band is **automatically confirmed** and closed as soon as OCR runs, so the detected chord chips or lyric table cells are immediately selectable and editable.
- You can re-open search-band editing anytime from the right side panel if you need to adjust a region and search again.

## Multi-Page PDF Workflow

1. Select page 1 in **Step 1 (Upload)** and walk through Steps 2–15.
2. In **Step 15 (Partitur)**, use the **next page selector** to pick another page from the same PDF.
3. Repeat Steps 2–15 — ScoreBridge OMR merges completed pages continuously with sequential measure numbers into a single MusicXML 4.0 export.
4. Use the compact **page selector** next to the top breadcrumb (always visible across all steps; enabled once more than one page is processed) to switch between processed pages.
