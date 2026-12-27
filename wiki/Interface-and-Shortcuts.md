# Interface and Shortcuts

ScoreBridge OMR uses a **full-viewport layout** so the scanned sheet music gets maximum screen space.

## Layout Overview

- **Top Breadcrumb Bar:** Spans the full window width with Steps `1` through `15` (auto-scrolls to keep the active step visible) and the **Settings** button docked on the right.
- **Overlay Canvas (Center/Left):** Takes all remaining width and height beside the right panel. In Step 15 it is replaced by the full-size confirmed score preview.
- **Right Step Panel (`<aside>`):** Docked flush to the right edge at full height below the breadcrumb bar. Shows controls for the active step (scroll lists expand dynamically to use available vertical space) plus the **Auto-detection target bar** pinned above **`← Back` / `Next →`** at the bottom.
  - **Drag-to-Resize:** Drag the vertical separator on the left edge of the right panel to resize it smoothly between **`280 px`** and **`760 px`** (capped at `65%` of window width).
  - **Reset Width:** Double-click the separator (or press `Home` while it is focused) to reset to the default **`360 px`**.
  - **Persistence:** Your preferred width is saved locally in `localStorage` (`scorebridge_side_panel_width_v1`).
  - **Collapse:** Toggle the panel open or closed via the header button when you want maximum canvas width.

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

- **Undo / Redo:** Reverts or reapplies edits in the current workflow state.
- **Opacity slider:** Adjusts overlay visibility against the original scan.
- **Zoom controls:** Fit full page, fit width, fit height, zoom in (`Ctrl++`), zoom out (`Ctrl+-`), **Zoom area (`Ctrl+Z`)**, and reset.
- **Tools:**
  - **Select / Move (`MousePointer2`):** Click to select, drag to move, `Shift`/`Ctrl` to multi-select, or hold `Shift` and drag a **marquee box**.
  - **Add (`+`):** Places elements for the active step using the current tool settings in the right panel.
  - **Eraser:** Click any element to remove it directly (or unlink beams / strip dots depending on step).
  - **Pan:** Drag the viewport around when zoomed in.
  - **Zoom area (`ScanSearch` / `Ctrl+Z`):** Drag a blue rectangle to zoom in and center that region; automatically returns to your previous tool right after zooming.
  - **Delete (`Trash2`):** Removes all currently selected items *(separate from **Alle entfernen**, which resets the whole step)*.
  - **Fullscreen:** Expands the workspace while keeping the top breadcrumb and toggleable right panel.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl++` / `Ctrl+-` | Zoom in / Zoom out *(displayed in button tooltips)* |
| `Ctrl+Z` | Toggle **Zoom area** box tool *(auto-restores previous tool after drag)* |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo edit *(Undo is available in the canvas toolbar)* |
| `Ctrl+A` / `Cmd+A` | Select all elements in the active step (respects voice filter in Step 13) |
| `Delete` / `Backspace` | Delete selected element(s) |
| `Shift` + Drag | Marquee box selection (`Ctrl+Shift` adds to selection) |
| `Alt` + Drag *(Step 3)* | Move a single barline without moving aligned accolade barlines |
| `Enter` | Confirm inline edit (chord chips / lyric cells) |
| `Esc` | Cancel inline edit, exit Zoom area tool, close Settings popover, or exit fullscreen |
| `-` *(Step 14 lyric cell)* | Mark syllable hyphenation and automatically jump to the next note |
| `Ctrl+Enter` *(Step 14 verse box)* | Apply edited verse text 1:1 onto the note slots |
| `←` / `→` *(on side-panel separator)* | Resize right panel by `16 px` (`Shift` + arrow for `32 px`) |
| `Home` *(on side-panel separator)* | Reset right panel width to `360 px` |
