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
  shortcutsSectionTitle: string;
  shortcutsOpenButton: string;
  shortcutsOpenTitle: string;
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
    shortcutsSectionTitle: 'Keyboard Shortcuts',
    shortcutsOpenButton: 'Shortcut cheatsheet',
    shortcutsOpenTitle: 'Open keyboard shortcuts cheatsheet',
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
    shortcutsSectionTitle: 'Tastaturkürzel',
    shortcutsOpenButton: 'Tastenkürzel-Übersicht',
    shortcutsOpenTitle: 'Übersicht aller Tastaturkürzel öffnen',
  },
};

export function getAppShellStrings(lang: UiLanguage): AppShellStrings {
  return STRINGS[lang === 'de' ? 'de' : 'en'];
}

export type WorkflowStepId =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15;

export interface StepMetaItem {
  id: WorkflowStepId;
  short: string;
  title: string;
  subtitle: string;
}

const STEPS_META_I18N: Record<UiLanguage, StepMetaItem[]> = {
  en: [
    {
      id: 1,
      short: 'Upload',
      title: 'Step 1: Upload sheet music or PDF',
      subtitle:
        'Fully local image recognition without AI models or internet access. Choose a sheet music image, a PDF page, or a sample score and confirm to start.',
    },
    {
      id: 2,
      short: 'Staves',
      title: 'Step 2: Review & adjust staves',
      subtitle:
        'Adjust start and end points of each 5-line staff, add missed staves, verify accolade brackets, and pick detected instrument names.',
    },
    {
      id: 3,
      short: 'Barlines',
      title: 'Step 3: Barlines, repeats & endings',
      subtitle:
        'Move detected barlines along the staff, switch between single/double/final/repeat barlines, or add missing ones.',
    },
    {
      id: 4,
      short: 'Clefs',
      title: 'Step 4: Detect & correct clefs',
      subtitle:
        'Check the detected clef for each staff (treble, bass, or alto). Confirmed clefs are masked out from Step 7 onward.',
    },
    {
      id: 5,
      short: 'Key',
      title: 'Step 5: Key signature',
      subtitle:
        'Review key signatures per staff/system. Confirmed key signatures are masked out before notehead and rest detection.',
    },
    {
      id: 6,
      short: 'Time',
      title: 'Step 6: Time signature & meter',
      subtitle:
        'Check the detected time signature at the beginning of each staff or adjust numerator and denominator. Masked during subsequent detection.',
    },
    {
      id: 7,
      short: 'Noteheads',
      title: 'Step 7: Detect & correct noteheads',
      subtitle:
        'Move noteheads within a staff or add/remove notes. Clefs, key, and time signatures stay masked; note values follow in Step 8.',
    },
    {
      id: 8,
      short: 'Durations',
      title: 'Step 8: Note values, dots & voices',
      subtitle:
        'Check fill, duration (1/1–1/64), dots, beams, and voices (1–4) together so stacked dots are not misread as rests in Step 9.',
    },
    {
      id: 9,
      short: 'Rests',
      title: 'Step 9: Rests (incl. rest dots)',
      subtitle:
        'Detects rests and their dots together. Clefs, key, time signatures, and already dotted noteheads are excluded.',
    },
    {
      id: 10,
      short: 'Ties/Slurs',
      title: 'Step 10: Ties & slurs',
      subtitle:
        'Review detected ties and slurs, drag handles to adjust curvature, or add new arcs in "+" mode by clicking or dragging.',
    },
    {
      id: 11,
      short: 'Accidentals',
      title: 'Step 11: Local accidentals',
      subtitle:
        'Check local accidentals (♯, ♭, ♮) on individual noteheads via selection or the "+" tool for final pitch.',
    },
    {
      id: 12,
      short: 'Chords',
      title: 'Step 12: Chord symbols (optional)',
      subtitle:
        'Detects chord symbols in DE (H/B) and EN (B/Bb) automatically above staves. Adjust the search band manually if needed.',
    },
    {
      id: 13,
      short: 'Verify',
      title: 'Step 13: Measures, voices & check',
      subtitle:
        'Verify beat counts per measure and voice, fix headers and chord symbols directly, then optionally detect lyrics.',
    },
    {
      id: 14,
      short: 'Lyrics',
      title: 'Step 14: Lyrics (optional)',
      subtitle:
        'Detects lyrics and multi-verse lines offline as a table below the staves. Type syllables inline per cell and manage rows in the panel.',
    },
    {
      id: 15,
      short: 'Score',
      title: 'Step 15: Confirmed score',
      subtitle:
        'Preview the finished score, play it back, edit header metadata, export MusicXML, open in MuseScore, or continue with the next PDF page.',
    },
  ],
  de: [
    {
      id: 1,
      short: 'Upload',
      title: 'Schritt 1: Notenblatt oder PDF hochladen',
      subtitle:
        'Vollständig lokale Bilderkennung ohne KI-Modelle oder Internetverbindung. Wähle ein Notenblatt-Bild, eine PDF-Seite oder eine Beispiel-Partitur und bestätige zum Start.',
    },
    {
      id: 2,
      short: 'Notenlinien',
      title: 'Schritt 2: Notenlinien prüfen & anpassen',
      subtitle:
        'Verschiebe Anfangs- und Endpunkte der 5er-Zeilen beliebig, füge übersehene Zeilen hinzu, prüfe Akkoladen-Klammern und wähle erkannte Instrumentennamen per Combobox.',
    },
    {
      id: 3,
      short: 'Taktstriche',
      title: 'Schritt 3: Taktstriche, Wiederholungen & Endzeichen',
      subtitle:
        'Verschiebe erkannte Taktstriche entlang der Notenzeile, wechsle zwischen Taktstrich/Wiederholung/Endzeichen oder ergänze fehlende.',
    },
    {
      id: 4,
      short: 'Notenschlüssel',
      title: 'Schritt 4: Notenschlüssel erkennen & korrigieren',
      subtitle:
        'Prüfe den erkannten Notenschlüssel je Notenzeile (Violin-, Bass- oder Altschlüssel). Bestätigte Schlüssel werden ab Schritt 7 bei der Noten- und Pausenerkennung ausgeblendet.',
    },
    {
      id: 5,
      short: 'Tonart',
      title: 'Schritt 5: Tonart (Generalvorzeichen)',
      subtitle:
        'Prüfe die Generalvorzeichen je Notenzeile/System. Bestätigte Tonart-Vorzeichen werden vor Notenköpfen und Pausen ausgeblendet, damit sie nicht als Noten oder lokale Vorzeichen fehlinterpretiert werden.',
    },
    {
      id: 6,
      short: 'Taktangabe',
      title: 'Schritt 6: Taktangabe & Taktart',
      subtitle:
        'Prüfe die erkannte Taktangabe am Zeilenanfang oder passe Zähler und Nenner an. Die erkannte Taktangabe wird bei der nachfolgenden Noten- und Pausenerkennung ausgespart.',
    },
    {
      id: 7,
      short: 'Notenköpfe',
      title: 'Schritt 7: Notenköpfe erkennen & korrigieren',
      subtitle:
        'Verschiebe Notenköpfe innerhalb der Notenzeile oder füge Noten hinzu/entferne sie. Schlüssel, Tonart und Taktangabe bleiben dabei maskiert; Füllung und Notenwert folgen in Schritt 8.',
    },
    {
      id: 8,
      short: 'Notenwerte',
      title: 'Schritt 8: Notenwerte & Punktierungen',
      subtitle:
        'Prüfe Füllung, Notenwert (1/1–1/64), Punktierungen, Notenbalken und Stimmen (1–4) gemeinsam. So werden gestapelte Punkte bei zweistimmigen Noten in Schritt 9 nicht als Pausen fehlinterpretiert.',
    },
    {
      id: 9,
      short: 'Pausen',
      title: 'Schritt 9: Pausen (inkl. Pausen-Punktierungen)',
      subtitle:
        'Erkennt Pausen und im selben Schritt deren Punktierungen. Schlüssel, Tonart, Taktangabe und bereits punktierte Notenköpfe werden dabei ausgespart.',
    },
    {
      id: 10,
      short: 'Bögen',
      title: 'Schritt 10: Halte- & Bindebögen erkennen',
      subtitle:
        'Prüfe erkannte Halte- und Bindebögen, passe die Bogenwölbung per Griff an oder ergänze Bögen im „+“-Modus per Klick (zur nächsten Note) bzw. Ziehen (über mehrere Noten).',
    },
    {
      id: 11,
      short: 'Vorzeichen',
      title: 'Schritt 11: Lokale Vorzeichen an Einzelnoten',
      subtitle:
        'Prüfe lokale Versetzungszeichen (♯, ♭, ♮) an einzelnen Notenköpfen per Auswahl oder „+“-Werkzeug für die endgültige Tonhöhe.',
    },
    {
      id: 12,
      short: 'Akkorde',
      title: 'Schritt 12: Akkordsymbole erkennen (optional)',
      subtitle:
        'Erkennt Akkordsymbole in DE (H/B) und EN (B/Bb) automatisch oberhalb der Notenzeilen — auch über Fingersätzen/Zahlen. Bei Bedarf lässt sich der Suchbereich manuell per Maus anpassen.',
    },
    {
      id: 13,
      short: 'Kontrolle',
      title: 'Schritt 13: Takte, Stimmen & Endkontrolle',
      subtitle:
        'Prüfe jeden Takt pro Stimme auf korrekte Schlagzahlen, korrigiere Kopfdaten sowie Akkordsymbole direkt und prüfe anschließend optional Liedtexte.',
    },
    {
      id: 14,
      short: 'Liedtext',
      title: 'Schritt 14: Liedtext erkennen (optional)',
      subtitle:
        'Erkennt Liedtexte und mehrstrophige Textzeilen offline als Tabelle unterhalb der Noten. Texteingabe erfolgt direkt inline je Zelle; Zeilen, Strophen und Wiederholungen werden im Menü gesteuert.',
    },
    {
      id: 15,
      short: 'Partitur',
      title: 'Schritt 15: Bestätigte Partitur',
      subtitle:
        'Prüfe die fertige Partitur, spiele sie ab, exportiere MusicXML oder wähle bei mehrseitigen PDFs die nächste Seite.',
    },
  ],
};

export function getStepsMeta(lang: UiLanguage): StepMetaItem[] {
  return STEPS_META_I18N[lang === 'de' ? 'de' : 'en'];
}

export function getClefOptions(lang: UiLanguage) {
  return lang === 'de'
    ? [
        { value: 'treble' as const, label: 'Violinschlüssel (G)', shortLabel: 'Violin' },
        { value: 'bass' as const, label: 'Bassschlüssel (F)', shortLabel: 'Bass' },
        { value: 'alto' as const, label: 'Altschlüssel (C)', shortLabel: 'Alt' },
      ]
    : [
        { value: 'treble' as const, label: 'Treble clef (G)', shortLabel: 'Treble' },
        { value: 'bass' as const, label: 'Bass clef (F)', shortLabel: 'Bass' },
        { value: 'alto' as const, label: 'Alto clef (C)', shortLabel: 'Alto' },
      ];
}

export function getBarlineLabels(lang: UiLanguage) {
  return lang === 'de'
    ? {
        single: 'Einfacher Taktstrich (|)',
        double: 'Doppeltaktstrich (||)',
        final: 'Schlussstrich / Endzeichen (|])',
        'repeat-start': 'Wiederholung Anfang (|:)',
        'repeat-end': 'Wiederholung Ende (:|)',
      }
    : {
        single: 'Single barline (|)',
        double: 'Double barline (||)',
        final: 'Final barline (|])',
        'repeat-start': 'Repeat start (|:)',
        'repeat-end': 'Repeat end (:|)',
      };
}

export function getNoteTypeLabels(lang: UiLanguage) {
  return lang === 'de'
    ? {
        whole: 'Ganze (1/1)',
        half: 'Halbe (1/2)',
        quarter: 'Viertel (1/4)',
        eighth: 'Achtel (1/8)',
        '16th': 'Sechzehntel (1/16)',
        '32nd': 'Zweiunddreißigstel (1/32)',
        '64th': 'Vierundsechzigstel (1/64)',
      }
    : {
        whole: 'Whole (1/1)',
        half: 'Half (1/2)',
        quarter: 'Quarter (1/4)',
        eighth: 'Eighth (1/8)',
        '16th': '16th (1/16)',
        '32nd': '32nd (1/32)',
        '64th': '64th (1/64)',
      };
}

export interface WorkbenchStrings {
  workflowAria: string;
  stepWord: string;
  pageWord: string;
  completedAria: string;
  jumpToPageAria: string;
  processedPdfPagesTitle: (pages: string, active: number) => string;
  trySamplePrefix: string;
  preparingFile: string;
  dropzoneTitle: string;
  dropzoneSubtitle: string;
  activeSource: string;
  noFileLoaded: string;
  clearAll: string;
  clearAllTitle: string;
  clearAllCurrentTitle: string;
  redetect: string;
  redetectTitle: string;
  pdfPageLabel: string;
  previewAlt: string;
  pageCompletedAria: (page: number) => string;
  previewPlaceholder: string;
  back: string;
  next: string;
  detecting: string;
  advanceBuildScore: string;
  advanceLyrics: string;
  advanceVerify: string;
  advanceChords: string;
  advanceToStep: (step: number) => string;
  backToStep: (step: number) => string;
  collapsePanel: string;
  expandPanel: string;
  resizeHandleAria: string;
  resizeHandleTitle: string;
  previousItem: string;
  previousItemTitle: string;
  nextItemTitle: string;
  detectedStaves: string;
  // Errors in OmrScannerView
  selectFileFirstError: string;
  pdfRasterError: string;
  unsupportedFileError: string;
  // Overlay canvas toolbar & legend
  canvasDragHint: string;
  undoTitle: string;
  undoAria: string;
  redoTitle: string;
  redoAria: string;
  opacity: string;
  pageFitAria: string;
  fitPage: string;
  fitWidth: string;
  fitHeight: string;
  zoomOut: string;
  zoomReset100: string;
  zoomIn: string;
  zoomBox: string;
  zoomResetFitTitle: string;
  zoomResetFitAria: string;
  toolSelectAria: string;
  inputModeAria: string;
  eraserToolAria: string;
  panTool: string;
  editChordAria: string;
  enterLyricAria: string;
  legendPrev: string;
  legendCurrent: string;
  legendInput: string;
  legendSelected: string;
  legendNextEdited: string;
  // Step 15 ConfirmedScoreWorkspace
  scorePreviewTitle: string;
  measuresLabel: (count: number) => string;
  notesRestsLabel: (count: number) => string;
  exitFullscreenTitle: string;
  exitFullscreenAria: string;
  enterFullscreenTitle: string;
  enterFullscreenAria: string;
  recognizedNotesTitle: string;
  clickForFineTune: string;
  instrumentsPlaybackLabel: string;
  mutePartTitle: (name: string) => string;
  soloPartTitle: (name: string) => string;
  colMeasure: string;
  colElements: string;
  colPitches: string;
  colConfidence: string;
  pickup: string;
  measureN: (n: number) => string;
  restLabel: (type: string) => string;
  generatedXmlTitle: string;
  copied: string;
  copyXml: string;
  confirmedScoreHeading: (title: string) => string;
  untitledScore: string;
  instrumentsCount: (parts: number, staves: number) => string;
  mergedPdfPages: (pages: string, done: number, total: number) => string;
  metaTitle: string;
  metaTitlePlaceholder: string;
  metaComposer: string;
  metaLyricist: string;
  metaOptionalPlaceholder: string;
  metaMoreToggle: string;
  metaSubtitle: string;
  metaArranger: string;
  metaCopyright: string;
  stop: string;
  play: string;
  hideXml: string;
  showXml: string;
  exportXml: string;
  openingMuseScore: string;
  openInMuseScore: string;
  museScoreOpened: (filePath: string) => string;
  museScoreSavedFallback: (filePath: string) => string;
  museScoreOpenFailed: string;
  museScoreTransferFailed: string;
  noteInspectorTitle: string;
  isRestLabel: string;
  pitchAria: string;
  accidentalAria: string;
  octaveAria: string;
  octaveOption: (oct: number) => string;
  noteValueLabel: string;
  noteValueAria: string;
  noteInspectorEmptyHint: string;
  nextPageTitle: string;
  nextPageDesc: string;
  prevPdfPageAria: string;
  nextPdfPageAria: string;
  loadingPreview: string;
  previewAltPage: (page: number) => string;
  noPreviewAvailable: string;
  previewLoadFailed: string;
  pageStatusCompleted: (page: number) => string;
  pageStatusStarted: (page: number) => string;
  pageStatusNew: (page: number) => string;
  preparingPage: (page: number) => string;
  openPage: (page: number) => string;
  confirmStartPage: (page: number) => string;
  // Full auto-detection
  autoDetectButton: string;
  autoDetectButtonShort: string;
  autoDetectButtonTitle: (targetStep: WorkflowStepId, startStep?: WorkflowStepId) => string;
  autoDetectTargetLabel: string;
  autoDetectModalTitle: string;
  autoDetectModalSubtitle: (targetStep: WorkflowStepId, startStep?: WorkflowStepId) => string;
  autoDetectProgressLabel: (done: number, total: number) => string;
  autoDetectCancelling: string;
  autoDetectCancel: string;
  autoDetectClose: string;
  autoDetectOpenLastStep: (step: number) => string;
  autoDetectDone: (targetStep: WorkflowStepId) => string;
  autoDetectChordWarning: (msg: string) => string;
  autoDetectLyricsWarning: (msg: string) => string;
  autoDetectFailedAt: (step: number, msg: string) => string;
  autoDetectCancelledMsg: string;
  // Next-page upload & append mode
  nextPageSingleDesc: string;
  uploadNextPageButton: string;
  uploadNextPageHint: string;
  appendModeBanner: (page: number) => string;
  appendModeCancel: string;
  mergedPagesLabel: (pages: string) => string;
  orSelectExistingPdfPage: string;
}

const WORKBENCH_STRINGS: Record<UiLanguage, WorkbenchStrings> = {
  en: {
    workflowAria: 'Guided recognition workflow',
    stepWord: 'Step',
    pageWord: 'Page',
    completedAria: 'Completed',
    jumpToPageAria: 'Jump to processed page',
    processedPdfPagesTitle: (pages, active) =>
      `Processed PDF pages: ${pages} (current PDF page: ${active})`,
    trySamplePrefix: 'Try sample:',
    preparingFile: 'Preparing file locally…',
    dropzoneTitle: 'Drop sheet music image or PDF here, or choose a file',
    dropzoneSubtitle: 'PNG, JPG, WEBP, and multi-page PDFs · 100% local processing',
    activeSource: 'Active source',
    noFileLoaded: 'No file loaded yet',
    clearAll: 'Clear all',
    clearAllTitle: 'Remove all items in this step',
    clearAllCurrentTitle: 'Remove all items in the current step',
    redetect: 'Re-detect',
    redetectTitle: 'Re-run local detection for this step',
    pdfPageLabel: 'PDF page:',
    previewAlt: 'Preview of the uploaded score',
    pageCompletedAria: (p) => `Page ${p} already completed`,
    previewPlaceholder: 'Preview appears after selecting a file',
    back: 'Back',
    next: 'Next',
    detecting: 'Detecting…',
    advanceBuildScore: 'Build score (Ctrl+→)',
    advanceLyrics: 'Go to lyrics (Ctrl+→)',
    advanceVerify: 'Go to verification (Ctrl+→)',
    advanceChords: 'Go to chords (Ctrl+→)',
    advanceToStep: (s) => `Continue to Step ${s} (Ctrl+→)`,
    backToStep: (s) => `Back to Step ${s} (Ctrl+←)`,
    collapsePanel: 'Collapse side panel',
    expandPanel: 'Expand side panel',
    resizeHandleAria: 'Drag to resize the right side panel',
    resizeHandleTitle: 'Drag to resize width (double-click to reset)',
    previousItem: '← Previous',
    previousItemTitle: 'Select previous item (Alt+←)',
    nextItemTitle: 'Select next item (Alt+→)',
    detectedStaves: 'Detected staves:',
    selectFileFirstError: 'Please select a sheet music image or PDF file first.',
    pdfRasterError: 'Local PDF page rendering failed.',
    unsupportedFileError: 'Supported formats: PNG, JPG, WEBP, and PDF files.',
    canvasDragHint: 'Drag image area',
    undoTitle: 'Undo (Ctrl+Z)',
    undoAria: 'Undo',
    redoTitle: 'Redo (Ctrl+Y / Ctrl+Shift+Z)',
    redoAria: 'Redo',
    opacity: 'Opacity',
    pageFitAria: 'Page fit',
    fitPage: 'Fit whole page (Ctrl+0)',
    fitWidth: 'Fit to width (Ctrl+1)',
    fitHeight: 'Fit to height (Ctrl+2)',
    zoomOut: 'Zoom out (Ctrl + -)',
    zoomReset100: 'Actual size (100%)',
    zoomIn: 'Zoom in (Ctrl + +)',
    zoomBox: 'Zoom area (Z)',
    zoomResetFitTitle: 'Reset zoom (fit page)',
    zoomResetFitAria: 'Reset zoom',
    toolSelectAria: 'Tool selection',
    inputModeAria: 'Input mode',
    eraserToolAria: 'Eraser tool',
    panTool: 'Pan view (M)',
    editChordAria: 'Edit chord symbol',
    enterLyricAria: 'Enter lyric syllable',
    legendPrev: 'Previous step',
    legendCurrent: 'Current step',
    legendInput: 'Active input',
    legendSelected: 'Selected',
    legendNextEdited: 'Later step (edited)',
    scorePreviewTitle: 'Score Preview',
    measuresLabel: (c) => `${c} measures`,
    notesRestsLabel: (c) => `${c} notes/rests`,
    exitFullscreenTitle: 'Exit fullscreen (Shift+F / Esc)',
    exitFullscreenAria: 'Exit fullscreen',
    enterFullscreenTitle: 'Enter fullscreen (Shift+F)',
    enterFullscreenAria: 'Enter fullscreen',
    recognizedNotesTitle: 'Recognized Notes (Score Preview & Export)',
    clickForFineTune: 'Click a note for optional fine-tuning',
    instrumentsPlaybackLabel: 'Instruments & Playback (M = Mute, S = Solo):',
    mutePartTitle: (name) => `Mute ${name}`,
    soloPartTitle: (name) => `Solo ${name}`,
    colMeasure: 'Measure',
    colElements: 'Items',
    colPitches: 'Detected sequence',
    colConfidence: 'Confidence',
    pickup: 'Pickup',
    measureN: (n) => `Measure ${n}`,
    restLabel: (type) => `Rest(${type})`,
    generatedXmlTitle: 'Generated MusicXML 4.0 (MuseScore-compatible)',
    copied: 'Copied',
    copyXml: 'Copy XML',
    confirmedScoreHeading: (title) => `Confirmed Score: ${title}`,
    untitledScore: 'Untitled Score',
    instrumentsCount: (p, s) => `${p} instruments (${s} staves)`,
    mergedPdfPages: (pages, done, total) => `Merged PDF pages: ${pages} (${done} / ${total})`,
    metaTitle: 'Title',
    metaTitlePlaceholder: 'Filename without extension',
    metaComposer: 'Composer / Music',
    metaLyricist: 'Lyrics / Text',
    metaOptionalPlaceholder: 'Optional',
    metaMoreToggle: 'More header fields',
    metaSubtitle: 'Subtitle',
    metaArranger: 'Arranger',
    metaCopyright: 'Copyright',
    stop: 'Stop',
    play: 'Play',
    hideXml: 'Hide MusicXML',
    showXml: 'Show MusicXML',
    exportXml: 'Export .musicxml',
    openingMuseScore: 'Opening MuseScore…',
    openInMuseScore: 'Open in MuseScore',
    museScoreOpened: (p) => `Opened in MuseScore (${p}).`,
    museScoreSavedFallback: (p) =>
      `MusicXML saved (${p}). Use "Export .musicxml" or configure the MuseScore path in Settings.`,
    museScoreOpenFailed: 'Could not open in MuseScore.',
    museScoreTransferFailed: 'MuseScore launch failed. Please use "Export .musicxml".',
    noteInspectorTitle: 'Note Fine-Tuning',
    isRestLabel: 'Rest',
    pitchAria: 'Pitch',
    accidentalAria: 'Accidental',
    octaveAria: 'Octave',
    octaveOption: (o) => `Oct. ${o}`,
    noteValueLabel: 'Note value:',
    noteValueAria: 'Note value',
    noteInspectorEmptyHint:
      'Click a note or rest in the score preview to adjust pitch or duration before exporting to MuseScore.',
    nextPageTitle: 'Select next page',
    nextPageDesc:
      'Pick another PDF page. Confirming restarts Step 2 and appends the measures to the score.',
    prevPdfPageAria: 'Previous PDF page',
    nextPdfPageAria: 'Next PDF page',
    loadingPreview: 'Loading preview…',
    previewAltPage: (p) => `Preview PDF page ${p}`,
    noPreviewAvailable: 'No preview available',
    previewLoadFailed: 'Could not load page preview.',
    pageStatusCompleted: (p) => `Page ${p} is already completed (opens saved state).`,
    pageStatusStarted: (p) => `Page ${p} was already started (opens saved state).`,
    pageStatusNew: (p) => `Page ${p} has not been processed yet (starts at Step 2).`,
    preparingPage: (p) => `Preparing page ${p}…`,
    openPage: (p) => `Open page ${p}`,
    confirmStartPage: (p) => `Confirm page ${p} & start Step 2`,
    autoDetectButton: 'Full auto-detection',
    autoDetectButtonShort: 'Auto',
    autoDetectButtonTitle: (targetStep, startStep = 1) =>
      startStep > 1
        ? startStep === targetStep
          ? `Automatically run Step ${targetStep} and open it`
          : `Automatically run Steps ${startStep}–${targetStep} and open Step ${targetStep}`
        : targetStep === 13
          ? 'Automatically run Steps 1–12 and open Step 13 for verification'
          : targetStep === 1
            ? 'Initialize Step 1 only'
            : `Automatically run through Step ${targetStep} and open it`,
    autoDetectTargetLabel: 'Run auto-detection until step',
    autoDetectModalTitle: 'Full Automatic Detection',
    autoDetectModalSubtitle: (targetStep, startStep = 1) =>
      startStep > 1
        ? startStep === targetStep
          ? `Running Step ${targetStep} locally. When finished, Step ${targetStep} will open.`
          : `Running Steps ${startStep}–${targetStep} locally. When finished, Step ${targetStep} will open.`
        : targetStep === 13
          ? 'Running Steps 1–12 locally. When finished, you will land directly in Step 13.'
          : targetStep === 1
            ? 'Initializing Step 1 locally.'
            : `Running locally up to Step ${targetStep}. When finished, Step ${targetStep} will open.`,
    autoDetectProgressLabel: (done, total) => `${done} / ${total} steps completed`,
    autoDetectCancelling: 'Cancelling…',
    autoDetectCancel: 'Cancel',
    autoDetectClose: 'Close',
    autoDetectOpenLastStep: (s) => `Open Step ${s}`,
    autoDetectDone: (targetStep) => `Complete — opening Step ${targetStep}…`,
    autoDetectChordWarning: (msg) => `Chord OCR skipped: ${msg}`,
    autoDetectLyricsWarning: (msg) => `Lyrics OCR skipped: ${msg}`,
    autoDetectFailedAt: (s, msg) => `Stopped at Step ${s}: ${msg}`,
    autoDetectCancelledMsg: 'Auto-detection cancelled. Completed steps have been kept.',
    nextPageSingleDesc:
      'Upload another sheet music image or PDF file to append its measures to this score.',
    uploadNextPageButton: 'Upload next page',
    uploadNextPageHint: 'Opens Step 1 to add another image or PDF page while keeping saved pages.',
    appendModeBanner: (p) => `Adding page ${p} — previous pages remain saved.`,
    appendModeCancel: 'Back to score (Step 15)',
    mergedPagesLabel: (pages) => `Merged pages: ${pages}`,
    orSelectExistingPdfPage: 'Or upload another file',
  },
  de: {
    workflowAria: 'Geführter Erkennungs-Workflow',
    stepWord: 'Schritt',
    pageWord: 'Seite',
    completedAria: 'Abgeschlossen',
    jumpToPageAria: 'Zur bearbeiteten Seite springen',
    processedPdfPagesTitle: (pages, active) =>
      `Bearbeitete PDF-Seiten: ${pages} (aktuelle PDF-Seite: ${active})`,
    trySamplePrefix: 'Beispiel testen:',
    preparingFile: 'Datei wird lokal vorbereitet…',
    dropzoneTitle: 'Notenblatt-Bild oder PDF hier ablegen oder Datei auswählen',
    dropzoneSubtitle: 'PNG, JPG, WEBP und mehrseitige PDFs · 100 % lokale Verarbeitung',
    activeSource: 'Aktive Quelle',
    noFileLoaded: 'Noch keine Datei geladen',
    clearAll: 'Alle entfernen',
    clearAllTitle: 'Alle Inhalte dieses Schritts entfernen',
    clearAllCurrentTitle: 'Alle Inhalte des aktuellen Schritts entfernen',
    redetect: 'Neu erkennen',
    redetectTitle: 'Lokale Erkennung für diesen Schritt neu ausführen',
    pdfPageLabel: 'PDF-Seite:',
    previewAlt: 'Vorschau der hochgeladenen Notenvorlage',
    pageCompletedAria: (p) => `Seite ${p} bereits abgeschlossen`,
    previewPlaceholder: 'Vorschau erscheint nach Dateiauswahl',
    back: 'zurück',
    next: 'weiter',
    detecting: 'Erkennen…',
    advanceBuildScore: 'Partitur erzeugen (Strg+→)',
    advanceLyrics: 'Zu Liedtext wechseln (Strg+→)',
    advanceVerify: 'Zur Kontrolle wechseln (Strg+→)',
    advanceChords: 'Zu Akkorden wechseln (Strg+→)',
    advanceToStep: (s) => `Weiter zu Schritt ${s} (Strg+→)`,
    backToStep: (s) => `Zurück zu Schritt ${s} (Strg+←)`,
    collapsePanel: 'Seitenleiste einklappen',
    expandPanel: 'Seitenleiste ausklappen',
    resizeHandleAria: 'Breite der rechten Seitenleiste per Ziehen anpassen',
    resizeHandleTitle: 'Ziehen zum Anpassen der Breite (Doppelklick für Standardbreite)',
    previousItem: '← Vorherige',
    previousItemTitle: 'Vorheriges Element wählen (Alt+←)',
    nextItemTitle: 'Nächstes Element wählen (Alt+→)',
    detectedStaves: 'Erkannte Notenzeilen:',
    selectFileFirstError: 'Bitte zuerst ein Notenblatt-Bild oder eine PDF-Datei auswählen.',
    pdfRasterError: 'Lokale PDF-Seitenrasterung fehlgeschlagen.',
    unsupportedFileError: 'Unterstützt werden PNG, JPG, WEBP und PDF-Dateien.',
    canvasDragHint: 'Bildausschnitt ziehen',
    undoTitle: 'Rückgängig (Strg+Z)',
    undoAria: 'Rückgängig',
    redoTitle: 'Wiederholen (Strg+Y / Strg+Umschalt+Z)',
    redoAria: 'Wiederholen',
    opacity: 'Deckkraft',
    pageFitAria: 'Seitenanpassung',
    fitPage: 'Ganze Seite anzeigen (Strg+0)',
    fitWidth: 'Auf Seitenbreite anpassen (Strg+1)',
    fitHeight: 'Auf Seitenhöhe anpassen (Strg+2)',
    zoomOut: 'Verkleinern (Strg + -)',
    zoomReset100: 'Originalgröße (100%)',
    zoomIn: 'Vergrößern (Strg + +)',
    zoomBox: 'Bereich zoomen (Z)',
    zoomResetFitTitle: 'Zoom zurücksetzen (Ganze Seite)',
    zoomResetFitAria: 'Zoom zurücksetzen',
    toolSelectAria: 'Werkzeugauswahl',
    inputModeAria: 'Eingabe-Modus',
    eraserToolAria: 'Lösch-Werkzeug',
    panTool: 'Bildausschnitt verschieben (M)',
    editChordAria: 'Akkordsymbol bearbeiten',
    enterLyricAria: 'Liedtext-Silbe eingeben',
    legendPrev: 'Vorheriger Schritt',
    legendCurrent: 'Aktueller Schritt',
    legendInput: 'Aktuelle Eingabe',
    legendSelected: 'Ausgewählt',
    legendNextEdited: 'Nachfolgender Schritt (bearbeitet)',
    scorePreviewTitle: 'Partitur-Vorschau',
    measuresLabel: (c) => `${c} Takte`,
    notesRestsLabel: (c) => `${c} Noten/Pausen`,
    exitFullscreenTitle: 'Vollbild beenden (Umschalt+F / Esc)',
    exitFullscreenAria: 'Vollbild beenden',
    enterFullscreenTitle: 'Vollbild öffnen (Umschalt+F)',
    enterFullscreenAria: 'Vollbild öffnen',
    recognizedNotesTitle: 'Erkannte Noten (Partitur-Vorschau & Export)',
    clickForFineTune: 'Klicken für optionale Feinkorrektur',
    instrumentsPlaybackLabel: 'Instrumente & Wiedergabe (M = Stumm, S = Solo):',
    mutePartTitle: (name) => `${name} stummschalten`,
    soloPartTitle: (name) => `${name} solo abspielen`,
    colMeasure: 'Takt',
    colElements: 'Elemente',
    colPitches: 'Erkannte Tonfolge',
    colConfidence: 'Sicherheit',
    pickup: 'Auftakt',
    measureN: (n) => `Takt ${n}`,
    restLabel: (type) => `Pause(${type})`,
    generatedXmlTitle: 'Generiertes MusicXML 4.0 (MuseScore-kompatibel)',
    copied: 'Kopiert',
    copyXml: 'XML kopieren',
    confirmedScoreHeading: (title) => `Bestätigte Partitur: ${title}`,
    untitledScore: 'Ohne Titel',
    instrumentsCount: (p, s) => `${p} Instrumente (${s} Systeme)`,
    mergedPdfPages: (pages, done, total) =>
      `Zusammengeführte PDF-Seiten: ${pages} (${done} / ${total})`,
    metaTitle: 'Titel',
    metaTitlePlaceholder: 'Dateiname ohne Endung',
    metaComposer: 'Komponist / Musik',
    metaLyricist: 'Text / Liedtext',
    metaOptionalPlaceholder: 'Optional',
    metaMoreToggle: 'Weitere Kopfdaten',
    metaSubtitle: 'Untertitel',
    metaArranger: 'Arrangeur',
    metaCopyright: 'Copyright',
    stop: 'Stopp',
    play: 'Anhören',
    hideXml: 'MusicXML ausblenden',
    showXml: 'MusicXML anzeigen',
    exportXml: '.musicxml exportieren',
    openingMuseScore: 'Öffne MuseScore…',
    openInMuseScore: 'In MuseScore öffnen',
    museScoreOpened: (p) => `In MuseScore geöffnet (${p}).`,
    museScoreSavedFallback: (p) =>
      `MusicXML gespeichert (${p}). Bitte über „.musicxml exportieren“ öffnen oder den MuseScore-Pfad in den Einstellungen angeben.`,
    museScoreOpenFailed: 'Konnte nicht an MuseScore übergeben werden.',
    museScoreTransferFailed:
      'Übergabe an MuseScore fehlgeschlagen. Bitte „.musicxml exportieren“ verwenden.',
    noteInspectorTitle: 'Noten-Feinkorrektur',
    isRestLabel: 'Pause',
    pitchAria: 'Tonhöhe',
    accidentalAria: 'Vorzeichen',
    octaveAria: 'Oktave',
    octaveOption: (o) => `Okt. ${o}`,
    noteValueLabel: 'Notenwert:',
    noteValueAria: 'Notenwert',
    noteInspectorEmptyHint:
      'Klicke auf eine Note oder Pause in der Partitur-Vorschau, um Tonhöhe oder Notenwert vor dem MuseScore-Export direkt anzupassen.',
    nextPageTitle: 'Nächste Seite auswählen',
    nextPageDesc:
      'Wähle eine weitere PDF-Seite aus. Nach Bestätigung startet Schritt 2 erneut und die Takte werden angehängt.',
    prevPdfPageAria: 'Vorherige PDF-Seite',
    nextPdfPageAria: 'Nächste PDF-Seite',
    loadingPreview: 'Vorschau wird geladen…',
    previewAltPage: (p) => `Vorschau PDF-Seite ${p}`,
    noPreviewAvailable: 'Keine Vorschau verfügbar',
    previewLoadFailed: 'Seitenvorschau konnte nicht geladen werden.',
    pageStatusCompleted: (p) => `Seite ${p} ist bereits abgeschlossen (öffnet gespeicherten Stand).`,
    pageStatusStarted: (p) => `Seite ${p} wurde bereits begonnen (öffnet gespeicherten Stand).`,
    pageStatusNew: (p) => `Seite ${p} ist noch nicht bearbeitet (startet ab Schritt 2).`,
    preparingPage: (p) => `Seite ${p} wird vorbereitet…`,
    openPage: (p) => `Seite ${p} öffnen`,
    confirmStartPage: (p) => `Seite ${p} bestätigen & ab Schritt 2 starten`,
    autoDetectButton: 'Vollautomatische Erkennung',
    autoDetectButtonShort: 'Auto',
    autoDetectButtonTitle: (targetStep, startStep = 1) =>
      startStep > 1
        ? startStep === targetStep
          ? `Schritt ${targetStep} automatisch ausführen und öffnen`
          : `Schritte ${startStep}–${targetStep} automatisch durchlaufen und Schritt ${targetStep} öffnen`
        : targetStep === 13
          ? 'Schritte 1–12 automatisch durchlaufen und direkt in Schritt 13 landen'
          : targetStep === 1
            ? 'Nur Schritt 1 initialisieren'
            : `Automatisch bis Schritt ${targetStep} durchlaufen und dort öffnen`,
    autoDetectTargetLabel: 'Automatische Erkennung bis Schritt',
    autoDetectModalTitle: 'Vollautomatische Erkennung',
    autoDetectModalSubtitle: (targetStep, startStep = 1) =>
      startStep > 1
        ? startStep === targetStep
          ? `Schritt ${targetStep} wird lokal ausgeführt. Danach öffnet sich direkt Schritt ${targetStep}.`
          : `Schritte ${startStep}–${targetStep} werden lokal durchlaufen. Danach öffnet sich direkt Schritt ${targetStep}.`
        : targetStep === 13
          ? 'Schritte 1–12 werden lokal nacheinander durchlaufen. Danach öffnet sich direkt Schritt 13.'
          : targetStep === 1
            ? 'Schritt 1 wird lokal initialisiert.'
            : `Läuft lokal bis Schritt ${targetStep}. Danach öffnet sich direkt Schritt ${targetStep}.`,
    autoDetectProgressLabel: (done, total) => `${done} / ${total} Schritte abgeschlossen`,
    autoDetectCancelling: 'Bricht ab…',
    autoDetectCancel: 'Abbrechen',
    autoDetectClose: 'Schließen',
    autoDetectOpenLastStep: (s) => `Zu Schritt ${s}`,
    autoDetectDone: (targetStep) => `Fertig — öffne Schritt ${targetStep}…`,
    autoDetectChordWarning: (msg) => `Akkord-OCR übersprungen: ${msg}`,
    autoDetectLyricsWarning: (msg) => `Liedtext-OCR übersprungen: ${msg}`,
    autoDetectFailedAt: (s, msg) => `Bei Schritt ${s} abgebrochen: ${msg}`,
    autoDetectCancelledMsg:
      'Automatische Erkennung abgebrochen. Bereits abgeschlossene Schritte bleiben erhalten.',
    nextPageSingleDesc:
      'Lade ein weiteres Notenblatt-Bild oder PDF hoch, um dessen Takte an diese Partitur anzuhängen.',
    uploadNextPageButton: 'Nächste Seite hochladen',
    uploadNextPageHint:
      'Öffnet Schritt 1 für eine weitere Bild- oder PDF-Seite. Bisherige Seiten bleiben gespeichert.',
    appendModeBanner: (p) => `Seite ${p} wird hinzugefügt — bisherige Seiten bleiben gespeichert.`,
    appendModeCancel: 'Zurück zur Partitur (Schritt 15)',
    mergedPagesLabel: (pages) => `Zusammengeführte Seiten: ${pages}`,
    orSelectExistingPdfPage: 'Oder weitere Datei hochladen',
  },
};

export function getWorkbenchStrings(lang: UiLanguage): WorkbenchStrings {
  return WORKBENCH_STRINGS[lang === 'de' ? 'de' : 'en'];
}
