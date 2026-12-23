import type { UiLanguage } from '../types/omr.ts';

export const STORAGE_UI_LANG_KEY = 'scorebridge_ui_language_v1';

export function normalizeUiLanguage(raw: unknown): UiLanguage {
  return raw === 'de' ? 'de' : 'en';
}

export interface AppShellStrings {
  nav: {
    omr: string;
    plugin: string;
    prd: string;
  };
  breadcrumbPrefix: string;
  mainNavAria: string;
  openNavAria: string;
  closeMenuAria: string;
  sidebarFooterTitle: string;
  downloadQml: string;
  settings: string;
  settingsTitle: string;
  languageLabel: string;
  languageHint: string;
  languageEnglish: string;
  languageGerman: string;
  defaultBadge: string;
}

const STRINGS: Record<UiLanguage, AppShellStrings> = {
  en: {
    nav: {
      omr: 'OMR Scanner',
      plugin: 'Plugin Code',
      prd: 'PRD Document',
    },
    breadcrumbPrefix: 'MuseScore OMR Plugin',
    mainNavAria: 'Main navigation',
    openNavAria: 'Open navigation',
    closeMenuAria: 'Close menu',
    sidebarFooterTitle: 'MuseScore Target',
    downloadQml: 'Download plugin (.qml)',
    settings: 'Settings',
    settingsTitle: 'Settings',
    languageLabel: 'Language',
    languageHint: 'English is the default. Applies to the menu and exported plugin defaults.',
    languageEnglish: 'English',
    languageGerman: 'Deutsch',
    defaultBadge: 'Default',
  },
  de: {
    nav: {
      omr: 'OMR-Scanner',
      plugin: 'Plugin-Code',
      prd: 'PRD-Dokument',
    },
    breadcrumbPrefix: 'MuseScore OMR Plugin',
    mainNavAria: 'Hauptnavigation',
    openNavAria: 'Navigation öffnen',
    closeMenuAria: 'Menü schließen',
    sidebarFooterTitle: 'MuseScore-Ziel',
    downloadQml: 'Plugin (.qml) laden',
    settings: 'Einstellungen',
    settingsTitle: 'Einstellungen',
    languageLabel: 'Sprache',
    languageHint: 'Standard ist English. Gilt für das Menü und die Plugin-Standardwerte.',
    languageEnglish: 'English',
    languageGerman: 'Deutsch',
    defaultBadge: 'Standard',
  },
};

export function getAppShellStrings(lang: UiLanguage): AppShellStrings {
  return STRINGS[lang === 'de' ? 'de' : 'en'];
}
