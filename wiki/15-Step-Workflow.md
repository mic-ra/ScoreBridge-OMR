# 15-Step Workflow

ScoreBridge OMR uses a **semi-automatic, guided 15-step workflow**. Each detection step builds on your confirmed corrections from earlier steps, preventing cascading recognition errors.

You can switch steps anytime via the full-width **breadcrumb bar** at the top or via the **`← zurück` / `weiter →`** buttons pinned to the bottom of the right step panel.

---

## Step Overview

| Step | Breadcrumb | What You Check & Edit |
| :---: | :--- | :--- |
| **1** | **Upload** | Load a score image (`PNG`, `JPG`, `JPEG`, `WEBP`), a **multi-page PDF** (pick any page), or a bundled sample sheet. |
| **2** | **Notenlinien** | Adjust detected 5-line staff start/end positions, add/remove staves, verify **accolade brackets (`[`) and piano braces (`{`)**, set instrument names (auto-detected via offline OCR), MusicXML abbreviations, and transposition. |
| **3** | **Taktstriche** | Move barlines along staves, switch types (single, double, final, repeats), and drag aligned accolade barlines together *(hold `Alt` to detach a single barline)*. |
| **4** | **Notenschlüssel** | Assign or correct **Treble (G)**, **Bass (F)**, or **Alto (C)** clefs per staff or across selected staves. Confirmed clefs are masked out before note/rest detection. |
| **5** | **Tonart** | Verify key signatures (`-7`♭ to `+7`♯) per staff and drag the left/right mask boundaries so key-signature accidentals are never misread as notes. |
| **6** | **Taktangabe** | Confirm time signatures (including mid-score meter changes and common/cut time). Confirmed headers are masked out before Step 7. |
| **7** | **Notenköpfe** | Move, add, or delete noteheads directly on the staff lines. Headers remain masked in blue. |
| **8** | **Notenwert** | Check filled/hollow note detection, **durations (`1/1`–`1/64`)**, **dots (`0·` / `1·` / `2·`)**, **beams**, stem directions, and **voices `1`–`4`** together so stacked dots are never mistaken for rests. |
| **9** | **Pausen** | Verify detected rests and their dots (`1/1`–`1/64`). Dotted noteheads remain masked to avoid false rest detections. |
| **10** | **Bögen** | Adjust ties and slurs (drag curve handles to reshape). In **`+`** mode, click a note to tie/slur to the next note, or drag across multiple notes for a phrase slur. |
| **11** | **Vorzeichen** | Review local note-level accidentals (`♯`, `♭`, `♮`) without altering the system key signature from Step 5. |
| **12** | **Akkorde** *(optional)* | Run offline 2D OCR for chord symbols (`Auto`, German `H`/`B`, or English `B`/`Bb`), including parenthesized chords like `(Gm)`. Drag chord chips in X/Y and double-click to edit inline. |
| **13** | **Kontrolle** | Measure-by-measure & voice-by-voice review matrix. Filter or highlight voices `1`–`4`, check beat-count badges, and jump straight into clef, key, meter, or chord corrections. |
| **14** | **Liedtext** *(optional)* | Offline multi-verse lyrics OCR (`deu+eng` default, `deu`, or `eng`). Edit syllables inline in the note-slot table (press `-` to hyphenate and jump to the next note) or edit full verse text using the numbered tabs (`1`, `2`, `3`, …) in the right panel (`Ctrl+Enter` to apply). |
| **15** | **Partitur** | Inspect the multi-part SVG score preview, play back audio (with transposition and per-part Mute/Solo), export **MusicXML 4.0 (`.musicxml`)**, click **In MuseScore öffnen**, or pick the next page of a multi-page PDF. |

---

## Automatic Search-Band Confirmation (Steps 12 & 14)

In **Step 12 (Akkorde)** and **Step 14 (Liedtext)**, the search-band adjustment mode starts active so you can drag or resize where OCR looks for chords or lyrics above/below each staff.

- When you click **Akkorde suchen** (Step 12) or **Liedtext suchen** (Step 14), the active search band is **automatically confirmed** and closed as soon as OCR runs, so the detected chord chips or lyric table cells are immediately selectable and editable.
- You can re-open search-band editing anytime from the right step panel if you need to adjust a region and search again.

## Multi-Page PDF Workflow

1. Select page 1 in **Step 1 (Upload)** and walk through Steps 2–15.
2. In **Step 15 (Partitur)**, use the **next page selector** to pick another page from the same PDF.
3. Repeat Steps 2–15 — ScoreBridge OMR merges completed pages continuously with sequential measure numbers into a single MusicXML 4.0 export.
4. Use the **page jump field** next to the top breadcrumb to switch between processed pages.
