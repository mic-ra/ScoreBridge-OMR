import type { UiLanguage } from '../types/omr.ts';

export const STORAGE_UI_LANG_KEY = 'scorebridge_ui_language_v1';

export function normalizeUiLanguage(raw: unknown): UiLanguage {
  return raw === 'de' ? 'de' : 'en';
}

export interface AppShellStrings {
  nav: {
    omr: string;
    prd: string;
  };
  breadcrumbPrefix: string;
  mainNavAria: string;
  openNavAria: string;
  closeMenuAria: string;
  sidebarFooterTitle: string;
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
}

const STRINGS: Record<UiLanguage, AppShellStrings> = {
  en: {
    nav: {
      omr: 'OMR Workbench',
      prd: 'PRD Document',
    },
    breadcrumbPrefix: 'ScoreBridge OMR',
    mainNavAria: 'Main navigation',
    openNavAria: 'Open navigation',
    closeMenuAria: 'Close menu',
    sidebarFooterTitle: 'Offline Desktop App',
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
  },
  de: {
    nav: {
      omr: 'OMR-Workbench',
      prd: 'PRD-Dokument',
    },
    breadcrumbPrefix: 'ScoreBridge OMR',
    mainNavAria: 'Hauptnavigation',
    openNavAria: 'Navigation öffnen',
    closeMenuAria: 'Menü schließen',
    sidebarFooterTitle: 'Lokale Desktop-App',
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
  },
};

export function getAppShellStrings(lang: UiLanguage): AppShellStrings {
  return STRINGS[lang === 'de' ? 'de' : 'en'];
}
