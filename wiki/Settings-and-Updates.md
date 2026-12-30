# Settings and Updates

Click the **Settings** button at the top right of the breadcrumb bar to configure language, MuseScore integration, and GitHub update checks.

## Available Settings

| Setting | Default | Values / Range | Persistence |
| :--- | :--- | :--- | :--- |
| **Language** | `English` | `English`, `Deutsch` | `runtime-config.json` (`uiLanguage`) & `localStorage` |
| **MuseScore executable path** | Auto-detected | Optional custom path to MuseScore executable (`musescorePath`) | `runtime-config.json` (`musescorePath`) |
| **Check automatically on startup** | **Enabled (`true`)** | On / Off (`autoCheckUpdates`) | `runtime-config.json` & `localStorage` |
| **Shortcut cheatsheet** | Button | Opens the bilingual keyboard shortcuts modal (`Esc` to close) | — |

The Settings popover also displays the **installed app version** (for example `Installed v3.2.0`) — this is the single place in the UI showing the version alongside the native window title **`ScoreBridge OMR - 3.2.0`**.

## Where `runtime-config.json` Lives

- **Portable ZIP:** `<extracted-folder>\data\runtime-config.json` *(enabled by the `.portable` marker beside `ScoreBridgeOMR.exe`; falls back to `%LOCALAPPDATA%\ScoreBridgeOMR\data\runtime-config.json` if the portable folder is read-only)*
- **Installed Setup EXE:** `%LOCALAPPDATA%\ScoreBridgeOMR\data\runtime-config.json`

## GitHub Update Check

ScoreBridge OMR checks strictly against the official repository **`mic-ra/ScoreBridge-OMR`** (`https://github.com/mic-ra/ScoreBridge-OMR`). The repository URL is fixed and cannot be redirected to arbitrary hosts.

- **Automatic startup check (`On` by default):** Once per launch, the app silently checks GitHub Releases (`/releases/latest`, with SemVer tag fallback) with an 8-second timeout. Offline errors during silent startup checks are suppressed so working offline stays distraction-free.
- **When a newer version exists:** A dismissible update banner appears above the workbench with direct HTTPS download links for **Portable (`.zip`)** and **Setup Installer (`.exe`)** assets when published.
- **Strict zero-network mode:** Turn off **Check automatically on startup** in Settings. With this switch disabled, ScoreBridge OMR makes zero outgoing requests unless you explicitly click **Check for updates**.
- **Manual check:** Click **Check for updates** inside Settings anytime to see your current version, latest release status, release notes, and verified GitHub download links.
