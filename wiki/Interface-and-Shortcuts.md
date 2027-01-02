# Interface and Shortcuts

ScoreBridge OMR uses a **full-viewport layout** so the scanned sheet music gets maximum screen space.

## Layout Overview

- **Top Breadcrumb Bar:** Spans the full window width with a compact **page selector** on the left (visible across all 15 steps without a "Page" label; disabled when `<= 1` page is loaded) and Steps `1` through `15` (auto-scrolls to keep the active step visible), with the app-wide **Fullscreen** toggle (`Shift+F`, works on all Steps `1–15` independent of the overlay editor) directly to the left of the **Settings** button (which also includes the **Shortcut cheatsheet** dialog) docked on the right.
- **Overlay Canvas (Center/Left):** Takes all remaining width and height beside the right panel. In Step 15 it is replaced by the full-size confirmed score preview. Supports **pinch-to-zoom** via trackpad gestures or 2-finger touchscreen pinch.
- **Right Side Panel (`<aside>`):** Docked flush to the right edge at full height below the breadcrumb bar. Shows controls for the active step (scroll lists expand dynamically to use available vertical space) plus the **Auto-detection target bar** pinned above **`← Back` / `Next →`** at the bottom.
  - **Drag-to-Resize:** Drag the vertical separator on the left edge of the right side panel to resize it smoothly between **`280 px`** and **`760 px`** (capped at `65%` of window width).
  - **Reset Width:** Double-click the separator (or press `Home` while it is focused) to reset to the default **`360 px`**.
  - **Persistence:** Your preferred width is saved locally in `localStorage` (`scorebridge_side_panel_width_v1`).
  - **Collapse / Expand:** Collapse the panel using the close control in its header (or press `^`) for maximum canvas width; when collapsed, the **Expand side panel** button appears in the canvas/score toolbar to reopen it.

## 5-Color Overlay Convention

Every editor step follows the same five colors for fast visual scanning:

| Color | Meaning |
| :--- | :--- |
| **Blue** | Confirmed elements from **previous steps** (reference & mask layer) |
| **Green** | Elements belonging to the **current active step** |
| **Violet** | Active input tool & live **mouseover stamp preview** |
| **Red** | Currently **selected** element(s) |
| **Amber / Yellow** | Already edited elements from **later steps** |

## Overlay Canvas Toolbar

- **Undo (`Ctrl+Z`) / Redo (`Ctrl+Y` / `Ctrl+Shift+Z`):** Reverts or reapplies edits in the current workflow state.
- **Opacity slider:** Adjusts overlay visibility against the original scan.
- **Zoom controls:** Fit whole page (`Ctrl+0`), Fit width (`Ctrl+1`), Fit height (`Ctrl+2`), Zoom out, Zoom in, **Zoom area (`Z`)**, Reset, plus **trackpad & touchscreen pinch-to-zoom**.
- **Tools:**
  - **Select / Move (`V`):** Click to select, drag to move (including whole selected staff bodies in Step 2), `Shift`/`Ctrl` to multi-select, or hold `Shift` and drag a **marquee box**.
  - **Add (`+`):** Places elements for the active step using the current tool settings in the right panel *(dedicated `+` shortcut with no double allocation; includes compact staff preview in Step 2 and time-signature placement in Step 6)*.
  - **Eraser (`D`):** Click any element to remove it directly (or unlink beams / strip dots depending on step).
  - **Pan view (`M`):** Drag the viewport around when zoomed in.
  - **Zoom area (`Z`):** Drag a blue rectangle to zoom in and center that region; automatically returns to your previous tool right after zooming.
  - **Delete (`Delete` / `Backspace`):** Removes all currently selected items *(separate from **Remove all**, which resets the whole step)*.
  - **Expand side panel (`^`):** Shown only when the right side panel is collapsed.
- **Complete Tooltips:** Every interactive button across the header, canvas toolbar, side panels, modals, and confirmed score preview includes a descriptive tooltip (with its keyboard shortcut where applicable).

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+Z` / `Cmd+Z` | **Undo** edit *(swapped from Zoom area)* |
| `Ctrl+Y` / `Ctrl+Shift+Z` | **Redo** edit |
| `Z` | Toggle **Zoom area** box tool *(auto-restores previous tool after drag)* |
| `Ctrl+0` / `Ctrl+1` / `Ctrl+2` | **Fit whole page** / **Fit width** / **Fit height** |
| `Ctrl+←` / `Ctrl+→` | **Back** to previous step / **Next** step |
| `Alt+←` / `Alt+→` | Select **Previous** / **Next** element |
| `V` | **Select & move** tool |
| `+` | **Add** tool *(dedicated single binding)* |
| `D` | **Erase** tool |
| `M` | **Pan view** tool |
| `Shift+F` | Toggle **Fullscreen** *(entire app, works on every step `1–15`)* |
| `^` | Toggle **Side panel** *(Steps `2–15`, works with EN `Shift+6` and DE `^` dead key)* |
| `#` / `B` *(Steps 11 Accidental & 13 Verify)* | Assign `#` (**sharp**) / `b` (**flat**) accidental to selected note(s) |
| `.` / `,` *(Steps 8 Duration, 9 Dots, 10 Rests & 13 Verify)* | **Increase** / **Decrease** augmentation dots (`0` ↔ `1` ↔ `2`) on selected note(s) or rest(s) |
| `Alt+↑` / `Alt+↓` *(contextual step adjustment)* | **Increase** / **Decrease** by step: Step 3 **Barline**: next/previous barline type · Step 4 **Clefs**: next/previous clef type · Step 5 **Key**: +/- accidentals · Step 6 **Time**: next/previous numerator · Step 7 **Noteheads**: pitch Up/Down · Step 8 **Duration**: increase/decrease Note value · Step 10 **Rests**: increase/decrease Rest value · Step 12 **Chords**: move selected chord to next/previous note *(and corresponding Verify modes)* |
| `Ctrl+A` / `Cmd+A` | Select all elements in the active step (respects voice filter in Step 13) |
| `Delete` / `Backspace` | Delete selected element(s) *(ignored inside text fields, inline editors, or modals)* |
| `Shift` + Drag | Marquee box selection (`Ctrl+Shift` adds to selection) |
| `Alt` + Drag *(Step 3)* | Move a single barline without moving aligned accolade barlines |
| `F2` *(Step 12 Chords & Step 13 Verify)* | Edit selected chord symbol inline on the score |
| `Enter` | Confirm inline edit (chord chips / lyric cells) |
| `Esc` | Cancel inline edit, clear selection, close Settings popover, or exit fullscreen |
| `-` *(Step 14 lyric cell)* | Mark syllable hyphenation and automatically jump to the next note |
| `Ctrl+Enter` *(Step 14 verse box)* | Apply edited verse text 1:1 onto the note slots |
| `←` / `→` *(on side-panel separator)* | Resize right panel by `16 px` (`Shift` + arrow for `32 px`) |
| `Home` *(on side-panel separator)* | Reset right panel width to `360 px` |
