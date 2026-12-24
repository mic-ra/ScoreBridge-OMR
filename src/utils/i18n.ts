import type { UiLanguage } from '../types/omr.ts';

export const STORAGE_UI_LANG_KEY = 'scorebridge_ui_language_v1';

export function normalizeUiLanguage(raw: unknown): UiLanguage {
  return raw === 'de' ? 'de' : 'en';
}

export interface AppShellStrings {
  closeMenuAria: string;
  settings: string;
  settingsTitle: string;
  languageLabel: string;
  languageHint: string;
  languageEnglish: string;
  languageGerman: string;
  defaultBadge: string;
  musescorePathLabel: string;
  musescorePathPlaceholder: string;
  musescoreSave: string;
  musescoreSaving: string;
  musescoreSaved: string;
  musescoreAutoDetected: string;
  musescoreNotDetected: string;
  updatesSectionTitle: string;
  updatesCurrentVersion: string;
  updatesAutoLabel: string;
  updatesAutoDefaultHint: string;
  updatesCheckButton: string;
  updatesCheckingButton: string;
  updatesHintAuto: string;
  updatesHintManual: string;
  updatesAvailableTitle: string;
  updatesUpToDateTitle: string;
  updatesNoReleasesTitle: string;
  updatesOpenRelease: string;
  updatesDownloadInstaller: string;
  updatesDownloadPortable: string;
  updatesDismissAria: string;
}

const STRINGS: Record<UiLanguage, AppShellStrings> = {
  en: {
    closeMenuAria: 'Close menu',
    settings: 'Settings',
    settingsTitle: 'Settings',
    languageLabel: 'Language',
    languageHint: 'English is the default. Saved locally for the desktop app.',
    languageEnglish: 'English',
    languageGerman: 'Deutsch',
    defaultBadge: 'Default',
    musescorePathLabel: 'MuseScore Executable (optional)',
    musescorePathPlaceholder: 'Auto-detected or full path to MuseScore4.exe',
    musescoreSave: 'Save path',
    musescoreSaving: 'Saving…',
    musescoreSaved: 'Saved',
    musescoreAutoDetected: 'Detected:',
    musescoreNotDetected: 'Not found automatically — .musicxml download remains available.',
    updatesSectionTitle: 'App Updates (GitHub)',
    updatesCurrentVersion: 'Installed',
    updatesAutoLabel: 'Check automatically on startup',
    updatesAutoDefaultHint: 'Default: Active',
    updatesCheckButton: 'Check for updates',
    updatesCheckingButton: 'Checking…',
    updatesHintAuto: 'Checks github.com/mic-ra/ScoreBridge-OMR on startup or manually.',
    updatesHintManual: 'Checks github.com/mic-ra/ScoreBridge-OMR only when clicked.',
    updatesAvailableTitle: 'Update available',
    updatesUpToDateTitle: 'You are up to date',
    updatesNoReleasesTitle: 'No GitHub release or version tag found yet.',
    updatesOpenRelease: 'Open on GitHub',
    updatesDownloadInstaller: 'Installer (.exe)',
    updatesDownloadPortable: 'Portable (.exe)',
    updatesDismissAria: 'Dismiss update notice',
  },
  de: {
    closeMenuAria: 'Menü schließen',
    settings: 'Einstellungen',
    settingsTitle: 'Einstellungen',
    languageLabel: 'Sprache',
    languageHint: 'Standard ist English. Wird lokal für die Desktop-App gespeichert.',
    languageEnglish: 'English',
    languageGerman: 'Deutsch',
    defaultBadge: 'Standard',
    musescorePathLabel: 'MuseScore-Programm (optional)',
    musescorePathPlaceholder: 'Automatisch erkannt oder Pfad zu MuseScore4.exe',
    musescoreSave: 'Pfad speichern',
    musescoreSaving: 'Speichert…',
    musescoreSaved: 'Gespeichert',
    musescoreAutoDetected: 'Erkannt:',
    musescoreNotDetected: 'Nicht automatisch gefunden — .musicxml-Download bleibt verfügbar.',
    updatesSectionTitle: 'Programm-Updates (GitHub)',
    updatesCurrentVersion: 'Installiert',
    updatesAutoLabel: 'Beim Start automatisch nach Updates suchen',
    updatesAutoDefaultHint: 'Standard: Aktiv',
    updatesCheckButton: 'Nach Updates suchen',
    updatesCheckingButton: 'Prüfe…',
    updatesHintAuto: 'Prüft github.com/mic-ra/ScoreBridge-OMR automatisch beim Start oder manuell.',
    updatesHintManual: 'Prüft github.com/mic-ra/ScoreBridge-OMR nur nach Klick.',
    updatesAvailableTitle: 'Update verfügbar',
    updatesUpToDateTitle: 'App ist aktuell',
    updatesNoReleasesTitle: 'Noch kein GitHub-Release oder Versions-Tag gefunden.',
    updatesOpenRelease: 'Auf GitHub öffnen',
    updatesDownloadInstaller: 'Installer (.exe)',
    updatesDownloadPortable: 'Portable (.exe)',
    updatesDismissAria: 'Update-Hinweis schließen',
  },
};

export function getAppShellStrings(lang: UiLanguage): AppShellStrings {
  return STRINGS[lang === 'de' ? 'de' : 'en'];
}
