import type { ProjectState } from '../types/omr.ts';

export const DEFAULT_PROJECT_STATE: ProjectState = {
  prdVersion: '2.0.0',
  lastUpdated: '2026-12-24',
  productName: 'ScoreBridge OMR — Standalone Offline Desktop App',
  vision:
    'Eine vollständig offline lauffähige Standalone-Desktop-App (Windows, macOS, Linux), die gedruckte oder fotografierte Notenblätter (PNG, JPG, WEBP) sowie PDF-Partituren ohne KI-Modelle und ohne Internetverbindung in einem semiautomatischen, geführten 15-Schritte-Workflow erkennt, nach jedem Schritt interaktive Korrekturen direkt auf dem Notenblatt erlaubt (sodass jeder Folgeschritt auf den korrigierten Daten des vorherigen aufbaut), valides MusicXML 4.0 exportiert und fertige Partituren per Klick direkt in MuseScore öffnet.',
  musescoreRepoUrl: 'https://github.com/musescore/musescore',
  architectureSummary:
    'ScoreBridge OMR läuft vollständig lokal als eigenständige Desktop-Anwendung (`dist-desktop/scorebridge-desktop.mjs` auf `127.0.0.1` + gebaute React-/Canvas-Oberfläche in `dist/`, gestartet im rahmenlosen Edge-/Chrome-App-Fenster ohne Konsole und ohne Plugin-Sandbox). Auf dem Major-Branch feature/lyrics-v5 (v5.0.0–v5.0.4, aufbauend auf feature/chord-symbols-v4 v4.0.0–v4.0.5) arbeitet ScoreBridge OMR vollständig ohne Cloud-APIs oder neuronale Netze in einem geführten 15-Schritte-Workflow mit durchgängiger, automatisch zum aktiven Tab scrollender Breadcrumb-Navigation, ein-/ausklappbarem rechtem Schritt-Menü (auch außerhalb von Fullscreen, inkl. fixierter ← zurück / weiter → Fußzeile) und `← Vorherige` / `Nächste →`-Elementwahl (im Fullscreen oben über die gesamte Seitenbreite inkl. Seiten-Sprungfeld bei mehrseitigen PDFs): (1) Upload (Bild/PDF/Beispiel & Seitenwahl), (2) Notenlinien inkl. Akkoladen, Spuren, Instrumentennamen-OCR, Abkürzung & Transposition, (3) Taktstriche/Wiederholungen/Endzeichen (inkl. Akkoladen-Kopplung), (4) Notenschlüssel, (5) Tonart, (6) Taktangabe, (7) Notenköpfe, (8) Notenwert & Punktierungen (CV-Füllungsprüfung, 1/1–1/64, Punktierungen, Balken, Fähnchen +70 %, 4 Stimmen, Taktkontrollfelder), (9) Pausen (inkl. Pausen-Punktierungen), (10) Bögen (Stimmen 1–4), (11) Vorzeichen (lokale Einzelnoten-Vorzeichen), (12) Akkorde (offline 2D-OCR in DE/EN inkl. geklammerter Akkordsymbole, anpassbarem Suchbereich, X/Y-Verschiebung & Inline-Eingabe), (13) Kontrolle (Spur-gebündelte Takt-Matrix, Stimmen-Filter/Highlight-Switch, direkte Kopfdaten- & Akkord-Korrektur), (14) Liedtext (Noten-Slot-Tabelle mit Inline-Silben-Eingabe, `-`-Auto-Sprung & kontextueller Silbentrennung/Extender, Zeilen für Strophen/Wiederholungen per Menü, bearbeitbarem Strophentext-Fenster mit Zahlen-Tabs sowie zeilenunterteiltem, mehrfachauswählbarem Suchbereich) sowie (15) Partitur (mehrspurige Partitur-Vorschau mit Strophen-Liedtexten & Akkordsymbolen, Mute/Solo-Mixer, Konzertstimmungs-AudioPlayer, `.musicxml`-Export und direktem Start in MuseScore).',
  nonFunctionalReqs: [
    'Verarbeitungszeit pro einzelner Notenseite unter 8 Sekunden bei Standard-Auflösung (150–300 DPI).',
    '100 % valides MusicXML 4.0 (score-partwise) kompatibel mit src/importexport/musicxml/ im MuseScore-Repository.',
    'Fehlertolerante Taktprüfung: Takte mit abweichender Schlagzahl werden markiert statt still verworfen.',
    'Semiautomatischer 15-Schritte-Workflow mit sofortiger manueller Korrektur vor jedem Folgeschritt und direkter Öffnung der fertigen Partitur in MuseScore (4.x & 3.6).',
    'Datenschutz & Transparenz: Rein lokale Verarbeitung auf 127.0.0.1 ohne Cloud-Server und ohne Telemetrie.',
    'Veröffentlichungs- und Betriebsmodell: Ausschließlich als lokale Standalone-Desktop-App (Windows-Installer `.exe`, portables Windows-ZIP ohne Installation sowie lokales Desktop-Bundle); das frühere MuseScore-QML-Plugin wurde verworfen.',
  ],
  milestones: [
    {
      id: 'ms-1',
      title: 'M1: OMR-Erkennungs-Engine & MusicXML-Builder',
      target: 'Sprint 1',
      status: 'Abgeschlossen',
    },
    {
      id: 'ms-2',
      title: 'M2: Visuelle Notenvorschau & Audio-Verifikation',
      target: 'Sprint 2',
      status: 'Abgeschlossen',
    },
    {
      id: 'ms-3',
      title: 'M3: Standalone-Desktop-App & MuseScore-Start (v2.0.0)',
      target: 'Sprint 3',
      status: 'Abgeschlossen',
    },
    {
      id: 'ms-4',
      title: 'M4: C++ Modul-Integration & Mehrstimmiges PDF-Batching',
      target: 'Sprint 4',
      status: 'Geplant',
    },
    {
      id: 'ms-5',
      title: 'M5: Akkoladen, Grand Staff & Mehrspur-Export (v2.0.0–v2.1.0)',
      target: 'Sprint 5',
      status: 'Abgeschlossen',
    },
  ],
  requirements: [
    {
      id: 'req-1',
      code: 'REQ-001',
      title: 'Bild- und PDF-Upload im Plugin und Web-Tester',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Unterstützung für PNG-, JPEG-, WEBP-Scans sowie PDF-Notenblätter als Eingabeformat für die automatische Notenerkennung.',
      acceptanceCriteria:
        'Nutzer können eine Bild- oder PDF-Datei auswählen; Base64-Payload wird fehlerfrei an den OMR-Endpunkt übergeben.',
      museScoreRef: 'src/plugins/api/qmlplugin.h (FileDialog & FileIO)',
      updatedAt: '2026-12-15',
    },
    {
      id: 'req-2',
      code: 'REQ-002',
      title: 'Erkennung von Schlüssel, Tonart, Taktart und Tempo',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Automatische Extraktion von Violin-/Bassschlüssel, Vorzeichenanzahl (fifths), Taktart (beats/beat-type) und Tempoangaben (BPM).',
      acceptanceCriteria:
        'Korrekte Metadaten werden in das <attributes>-Element des ersten Taktes im MusicXML geschrieben.',
      museScoreRef: 'src/importexport/musicxml/internal/musicxml/importmxmlpass1.cpp',
      updatedAt: '2026-12-15',
    },
    {
      id: 'req-3',
      code: 'REQ-003',
      title: 'Taktweise Noten-, Pausen- und Akkorderkennung',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Implementiert',
      description:
        'Erkennung von Tonhöhen (Step, Alter, Oktave), Notenwerten (Ganze bis Sechzehntel), Punktierungen, Pausen, Haltebögen und Akkorden.',
      acceptanceCriteria:
        'Jeder Takt liefert strukturierte Notenobjekte mit Konfidenzwert und optionalem Hinweis bei rhythmischer Unstimmigkeit.',
      museScoreRef: 'src/importexport/musicxml/internal/musicxml/importmxmlpass2.cpp',
      updatedAt: '2026-12-15',
    },
    {
      id: 'req-4',
      code: 'REQ-004',
      title: 'Deterministischer MusicXML 4.0 Export',
      category: 'Import-Export',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Erzeugung einer standardkonformen score-partwise MusicXML-4.0-Datei inklusive korrekter Divisions-Berechnung.',
      acceptanceCriteria:
        'Exportierte .musicxml-Datei lässt sich ohne Warnung in MuseScore 4 via Datei -> Öffnen oder Plugin-API laden.',
      museScoreRef: 'src/importexport/musicxml/internal/musicxml/musicxmlsupport.cpp',
      updatedAt: '2026-12-15',
    },
    {
      id: 'req-5',
      code: 'REQ-005',
      title: 'Lokale Standalone-Desktop-App mit 15-Schritte-Workbench & MuseScore-Start',
      category: 'Desktop-App',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Ausführung der kompletten interaktiven 15-Schritte-Oberfläche als eigenständige Offline-Desktop-App auf `127.0.0.1` (ohne MuseScore-QML-Plugin) mit integrierter PDF-Rasterung (`pdfjs-dist`), schrittweiser CV-/OCR-Korrektur und direkter Aktion „In MuseScore öffnen“ (`POST /api/desktop/open-in-musescore`), die valides MusicXML 4.0 atomar nach `%LOCALAPPDATA%\\ScoreBridgeOMR\\exports` schreibt und das lokal erkannte oder konfigurierte MuseScore-Programm sicher (`shell: false`) startet.',
      acceptanceCriteria:
        'Alle 15 Schritte laufen interaktiv lokal im Desktop-Fenster; in Schritt 15 lassen sich Partituren als `.musicxml` herunterladen oder per Klick direkt in MuseScore öffnen.',
      museScoreRef: 'server.ts (/api/desktop/*) & src/components/ConfirmedScoreWorkspace.tsx',
      updatedAt: '2026-12-23',
    },
    {
      id: 'req-6',
      code: 'REQ-006',
      title: 'Interaktive SVG-Notenvorschau und Audio-Kontrolle',
      category: 'Qualität & UX',
      priority: 'Soll',
      status: 'Implementiert',
      description:
        'Direkte Darstellung der erkannten Noten als Notensystem im Browser inkl. Web-Audio-Wiedergabe und Takt-Hervorhebung zum Abgleich mit dem Original.',
      acceptanceCriteria:
        'Nutzer können das erkannte Ergebnis sofort abspielen und einzelne Noten/Takte vor dem MuseScore-Export korrigieren.',
      museScoreRef: 'src/notation/view/notationview.cpp',
      updatedAt: '2026-12-15',
    },
    {
      id: 'req-7',
      code: 'REQ-007',
      title: 'Eigenständiges Desktop-Bundle (scorebridge-desktop.mjs) & Windows-Starter',
      category: 'Desktop-App',
      priority: 'Soll',
      status: 'Implementiert',
      description:
        'Per `npm run build:desktop` (`vite build` + `esbuild`) erzeugtes Standalone-Paket (`dist/` + `dist-desktop/scorebridge-desktop.mjs`) ohne TypeScript-Abhängigkeit zur Laufzeit. Bindet im `--desktop`-Modus strikt an `127.0.0.1` mit dynamisch freiem Port (`--port=0`), prüft `Host`-/`Origin`-Header, schreibt `desktop-session.json`, öffnet über `Launch-ScoreBridgeOMR.vbs` / `.ps1` ein rahmenloses Edge-/Chrome-App-Fenster ohne Konsole, beendet sich mit `--auto-exit` nach Schließen des Fensters automatisch und prüft im `--check`-Modus Node.js, `dist/index.html`, `deu`/`eng`-Sprachdaten, MuseScore-Erkennung sowie `manifest.sha256`.',
      acceptanceCriteria:
        'Startet per Desktop-/Startmenü-Verknüpfung ohne schwarzes Konsolenfenster auf `127.0.0.1`; `--check` meldet `ok: true`, `distReady: true`, `deu`/`eng` und gültige SHA-256-Integrität.',
      museScoreRef: 'server.ts & installer/windows/Launch-ScoreBridgeOMR.ps1',
      updatedAt: '2026-12-23',
    },
    {
      id: 'req-8',
      code: 'REQ-008',
      title: 'Mehrstimmige Klaviersysteme (Grand Staff), Akkoladen & PDF-Seitenauswahl',
      category: 'OMR-Pipeline',
      priority: 'Kann',
      status: 'Implementiert',
      description:
        'Mehrseitige PDF-Seitenauswahl & Partitur-Zusammenführung (auch über mehrere Instrumente/Parts) in Schritt 14. v2.0.0–v2.1.0 (Stufe 1 + 2) liefert das vollständige Akkoladen- und Mehrspur-Datenmodell (OmrScorePart, accoladeIndex, trackIndex, partName, staffGroupType, grandStaffGroupId), automatische Erkennung kombinierter `[`- und `{`-Klammern entlang gemeinsamer linker Systemlinien, normalisierte Spur-Nummerierung, parallele Taktbündelung über alle Spuren einer Akkolade (inkl. Takt-Matrix in Schritt 13), mehrspurige Partitur-Vorschau (SheetMusicSvg), polyphone Audio-Wiedergabe sowie standardkonformen MusicXML-4.0-Export (<part-list>, <part-group>, <staves>2</staves>, per-Staff Schlüssel/Vorzeichen).',
      acceptanceCriteria:
        'Mehrseitige PDFs lassen sich (auch mehrspurig) verketten; kombinierte `[` + `{`-Akkoladen werden in Schritt 2 gemeinsam erkannt und verschoben; gleichzeitige Spuren einer Akkolade teilen dieselben Taktnummern in Schritt 13, in der Partitur-Vorschau, bei der Audio-Wiedergabe und im MusicXML-Export.',
      museScoreRef: 'src/engraving/dom/staff.cpp, src/utils/guidedScoreBuilder.ts & src/utils/musicXmlBuilder.ts',
      updatedAt: '2026-12-19',
    },
    {
      id: 'req-9',
      code: 'REQ-009',
      title: 'Lokale Git-Versionierung, Branch-Entwicklung & interaktiver Git Graph',
      category: 'Qualität & UX',
      priority: 'Soll',
      status: 'Verifiziert',
      description:
        'Verwaltung des Plugin- und App-Quellcodes inklusive PRD.md nach Branches (main, feature/offline-classical-omr, feature/guided-offline-omr, feature/accolades-multistaff) sowie Visualisierung als eigene Navigationsseite „Git Graph“ mit Zoom-Steuerung und horizontaler/vertikaler Scrollbar.',
      acceptanceCriteria:
        'Git Graph rendert den Commit-DAG über /api/git/graph inkl. Branch feature/accolades-multistaff (v2.0.0), lässt sich zoomen und scrollen und zeigt Branch-Spuren sowie Commit-Details.',
      museScoreRef: 'server.ts (/api/git/graph) & src/components/GitGraphView.tsx',
      updatedAt: '2026-12-18',
    },
    {
      id: 'req-10',
      code: 'REQ-010',
      title: 'Offline-OMR ohne KI-Modelle (Klassische Computer Vision)',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Vollständiger Ersatz externer KI-APIs durch deterministische klassische Bildverarbeitung (Sauvola-Lokaladaptiv, Schräglagen-Korrektur, Cluster-Header-Segmentierung, bidirektionale Balken-/16tel-Erkennung, Vorzeichen- und Punktierungserkennung, rhythmische Auto-Quantisierung) sowie mehrseitige lokale PDF-Rasterung.',
      acceptanceCriteria:
        'Die Desktop-App arbeitet vollständig ohne Internetverbindung, erkennt auch leicht gedrehte/schattierte Notenblätter zuverlässig und erlaubt Seitenwahl sowie Rasterung von PDFs lokal im Client.',
      museScoreRef: 'src/omr/classicalOmr.ts & src/utils/pdfRasterizer.ts',
      updatedAt: '2026-12-23',
    },
    {
      id: 'req-11',
      code: 'REQ-011',
      title: 'Geführter 16-Schritte Offline-OMR-Workflow (inkl. Akkorde, Kontrolle, Liedtext & Partitur)',
      category: 'Qualität & UX',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Mehrstufiger Offline-Erkennungsworkflow ab Upload im Breadcrumb: (1) Upload, (2) Notenlinien, (3) Taktstriche, (4) Notenschlüssel, (5) Tonart, (6) Taktangabe, (7) Notenköpfe, (8) Notenwert, (9) Punktierungen, (10) Pausen, (11) Bögen, (12) Vorzeichen, (13) Akkorde, (14) Kontrolle, (15) Liedtext (mehrstrophige Silbenerkennung unterhalb der Notenzeilen mit anpassbarem Suchbereich) und (16) Partitur (bestätigte Partitur-Vorschau inkl. mehrseitiger PDF-Zusammenführung und Seiten-Sprungfeld).',
      acceptanceCriteria:
        'Alle 16 Schritte sind über den Breadcrumb erreichbar; Schritt 15 („Liedtext“) folgt direkt nach Schritt 14 („Kontrolle“) und übergibt mehrstrophige Silben an Schritt 16 („Partitur“) sowie den MusicXML-4.0-Export.',
      museScoreRef: 'src/omr/guidedClassicalOmr.ts, src/omr/lyricOcr.ts, src/utils/guidedScoreBuilder.ts & src/components/ConfirmedScoreWorkspace.tsx',
      updatedAt: '2026-12-20',
    },
    {
      id: 'req-12',
      code: 'REQ-012',
      title: 'Canvas-Toolbar, Fullscreen inkl. Top-Breadcrumb, 5-Farben-Konvention & Mouseover-Vorschau',
      category: 'Qualität & UX',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Einheitliche 5-Farben-Konvention im Überlagerungs-Editor (vorherige Schritte Blau, aktueller Schritt Grün, aktuelle Eingabe & Stempel-Mouseover-Vorschau Violett, Auswahl Rot, bereits bearbeitete Folgeschritte kontraststarkes Gelb auf Weiß), Fullscreen-Modus (inkl. Escape) für Schritte 2–15 sowie Schritt 16 („Partitur“) mit durchgängiger Schritt-Breadcrumb-Leiste oben in voller Seitenbreite und ein-/ausklappbarem rechtem Schritt-Menü (auch außerhalb des Fullscreen-Modus, mit fixierter Fußzeile), kompakte Icon-only-Toolbar für Undo/Redo sowie [Mauscursor / + / Radierer / Bildausschnitt], Shift/Strg-Mehrfachauswahl und automatische Ansichtszentrierung.',
      acceptanceCriteria:
        'Das ein-/ausklappbare rechte Seitenmenü steht in normaler Ansicht und Fullscreen für die Schritte 2–16 konsistent zur Verfügung; alle 15 Editor-Schritte halten die 5-Farben-Konvention ein.',
      museScoreRef: 'src/components/GuidedOverlayCanvas.tsx, src/components/GuidedOmrWorkspace.tsx & src/components/ConfirmedScoreWorkspace.tsx',
      updatedAt: '2026-12-20',
    },
    {
      id: 'req-13',
      code: 'REQ-013',
      title: 'Mehrstimmigkeit in einer Spur (Stimmen 1–4, Mehrfachauswahl) & Schritt 13 „Kontrolle“',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Durchgängige Unterstützung für bis zu 4 unabhängige Stimmen auf demselben Notensystem (1 ↑, 2 ↓, 3 ↑, 4 ↓) über identische 4 Toggle-Buttons („Stimme“) in allen betroffenen Schritten: Schritt 8 („Notenwert“), Schritt 10 („Pausen“ inkl. „+“-Eingabe), Schritt 11 („Bögen“) und Schritt 13 („Kontrolle“ inkl. 4-Stimmen-Filter „Alle / 1 ↑ / 2 ↓ / 3 ↑ / 4 ↓“ und dynamischem Stimmenmodus). Ebenso einheitliches „Notenwert“-Bedienfeld (1/1 bis 1/64, DIVISIONS = 64) sowie Punktierung (0· / 1· / 2·) für Noten und Pausen in Schritt 8, 9, 10 und 13.',
      acceptanceCriteria:
        'Alle 4 Stimmen lassen sich in Schritt 8, 10, 11 und 13 identisch per Toggle aktivieren/kombinieren (mind. 1 Stimme bleibt aktiv); Pausen und Noten bieten überall „Notenwert“ 1/1–1/64 sowie Punktierung in Schritt 9, 10 und 13; Schritt 13 filtert korrekt über alle 4 Stimmen.',
      museScoreRef: 'src/utils/guidedScoreBuilder.ts & src/utils/musicXmlBuilder.ts',
      updatedAt: '2026-12-19',
    },
    {
      id: 'req-14',
      code: 'REQ-014',
      title: 'Notenbalken-Erkennung & -Ausrichtung (Schritt 8) sowie Bögen-Erkennung (Schritt 11)',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Erkennung zusammenhängender Notenbalken (1/8-Einfachbalken und 1/16-Doppelbalken) in Schritt 8 inklusive Geradheits-/Krümmungsprüfung und Mindestdicke gegen Bogen-Fehltreffer, gemeinsamer Halsausrichtung (stemDirection & geneigte Balkenlinie), Übertragung der Notenlänge auf verbundene Notenköpfe, manueller Balken-Anlage per „+ Balken (Start → Ende)“ sowie automatischer Notationsregel-Umwandlung zusammenhängender Fähnchen (innerhalb desselben Taktes, derselben Stimme und Schlaggruppe) in Notenbalken. Angezeigte geschwungene Fähnchen werden um ~70 % länger dargestellt. Verbalkte Notenseiten sind strikt an ihren Notenbalken gekoppelt (keine doppelten 1/16-Balken-Treffer, kein einzelner Hals-Griff/Fähnchen/1/4-Konflikt in derselben Richtung, automatische Balken-Auflösung bei erzwungenem Richtungswechsel oder „Aus Balken lösen“). Nach Schritt 10 (Pausen) erkennt Schritt 11 („Bögen“) Haltebögen (gleiche Tonhöhe) und Bindebögen (unterschiedliche Tonhöhen) per Kurven-CV auch ober-/unterhalb von Balken, ordnet sie bei Zweistimmigkeit stimmkorrekt zu (Stimme 1 über ↑-Hälsen/Balken, Stimme 2 unter ↓-Hälsen/Balken), erlaubt interaktives Ziehen der Bogenwölbung, vereinfachtes Setzen im „+“-Modus (Einzelklick auf eine Note fügt einen Bogen zur nächsten Note ein; Ziehen mit gehaltener Maustaste verbindet mehrere Noten mit Live-Vorschau) und exportiert <tie>/<tied>/<slur> in MusicXML, SVG und Web-Audio-Wiedergabe.',
      acceptanceCriteria:
        'Verbalkte Noten zeigen durchgängige schräge Balken ohne Bogen-Verwechslungen, ohne redundante Einzel-Fähnchen oder widersprüchliche Einzel-Halsgriffe/-Werte in derselben Richtung; Fähnchen (50–100 % länger dargestellt) werden je Takt und Schlag automatisch zu Balken gebündelt, und neue Balken lassen sich manuell per Start- und Endnote setzen; in Schritt 11 erzeugt ein Klick auf eine Note direkt einen Bogen zur nächsten (mit Hover-Vorschau) und Ziehen mit gehaltener Maustaste einen Bindebogen über mehrere Noten.',
      museScoreRef: 'src/omr/guidedClassicalOmr.ts & src/components/SheetMusicSvg.tsx',
      updatedAt: '2026-12-19',
    },
    {
      id: 'req-15',
      code: 'REQ-015',
      title: 'Offline-Liedtext-Erkennung (Schritt 15) inkl. mehrerer Strophen & anpassbarem Suchbereich',
      category: 'OMR-Pipeline',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'Offline-Erkennung gedruckter Liedtexte unterhalb der Notenzeilen (Schritt 14 nach Kontrolle, vor Schritt 15 Partitur) auf Basis zweistufiger Tesseract-OCR (`PSM.SINGLE_LINE` + `PSM.SINGLE_WORD`-Rettung mit lokalem `@tesseract.js-data/deu` und `@tesseract.js-data/eng` sowie Sprach-Dropdown `Auto (Deutsch + Englisch)` / `Deutsch` / `Englisch`, Standard `deu+eng`) und präziser 2D-Maskierung von Notenköpfen, Hälsen, Balken, Taktstrichen, Bögen, Schlüsseln und Tonarten. Im Pass 1 erkannte Zeilenwörter werden an Leerzeichen und Bindestrichen in Einzelsilben zerlegt (Satzzeichen bleiben an ihrer Silbe, z. B. `o,`, `ter.`) und strikt 1:1 von links nach rechts genau einem CV-Token bzw. einem Noten-Slot zugeordnet, sodass keine Silbe doppelt verwendet wird. Im Editor als Noten-Slot-Tabelle (Spalte pro Note/Akkord, Zeile pro Strophen-/Wiederholungszeile mit Zeilenbezeichner links, unschattierten Leerzellen und roter Hervorhebung aktiver Eingabezelle bzw. ausgewählter Zeilen samt Noten-Verbindungslinie). Im rechten Seitenmenü ersetzt ein bearbeitbares Strophen-Textfenster („Strophentext bearbeiten“) mit reinen Zahlen-Tabs (`1`, `2`, `3`, …) das frühere Zeilenauswahl- und Silbenlisten-Menü; geänderter Fließtext inkl. Silbentrennung (`Tan-nen-baum`) wird per `Übernehmen` (`Strg+Enter`) 1:1 auf die Noten-Slots der jeweiligen Strophenzeilen zurückgeschrieben. Silbentrennung nutzt analog zu MuseScore ausschließlich nachgestellte Bindestriche (`Tan-`, `nen-`, `baum`); Zeilen hinzufügen (drüber/drunter), entfernen sowie Strophen- (`Str. 1–4`) und Wiederholungszuordnungen (`Alle / 1.–3. Mal`, Mehrfachauswahl nur mit `Strg+Klick`) funktionieren auch während aktiver Suchbereich-Prüfung („Suchbereich bestätigen“) und unterstützen Mehrfachauswahl von Zeilen im Blatt (`Strg+Klick`, `Shift+Klick`, `Strg+A`).',
      acceptanceCriteria:
        'Der automatische Suchbereich überlappt keine Noten, erfasst Silben strikt 1:1 ohne Duplikate (z. B. `Tan-`, `nen-`, `baum`), erlaubt das Bearbeiten kompletter Strophentexte inkl. Silbentrennung über Zahlen-Tabs im Menü sowie inline direkt in der Tabelle, und exportiert eindeutige MusicXML-`<lyric number="...">`-Ebenen ohne doppelte Bindestriche.',
      museScoreRef: 'src/omr/lyricOcr.ts, src/utils/lyricSyllableParser.ts & src/utils/musicXmlBuilder.ts',
      updatedAt: '2026-12-21',
    },
    {
      id: 'req-16',
      code: 'REQ-016',
      title: 'Veröffentlichung ausschließlich als lokale Standalone-Desktop-App',
      category: 'Desktop-App',
      priority: 'Muss',
      status: 'Verifiziert',
      description:
        'ScoreBridge OMR wird ausschließlich als lokale Offline-Desktop-App für den jeweiligen Benutzer veröffentlicht (keine öffentliche Cloud-Webanwendung und kein MuseScore-QML-Plugin mehr), sodass die semiautomatische 15-Schritte-Korrektur jederzeit direkt verfügbar ist.',
      acceptanceCriteria:
        'PRD, Anwendung und Windows-Installer bilden das reine Standalone-Desktop-Modell ab; alle Legacy-Plugin-Dateien (`ScoreBridgeOMR.qml`, `omr-bridge-cli.mjs`, `PluginStudioView`) sind entfernt.',
      museScoreRef: 'server.ts & src/App.tsx',
      updatedAt: '2026-12-23',
    },
    {
      id: 'req-17',
      code: 'REQ-017',
      title: 'Gehärteter Windows-Installer (.exe) & portables Windows-ZIP ohne Installation',
      category: 'Desktop-App',
      priority: 'Soll',
      status: 'Implementiert',
      description:
        'Bereitstellung von installer/windows/install-scorebridge.ps1, build-portable.ps1, Launch-ScoreBridgeOMR.ps1/.vbs, uninstall-cleanup.ps1, ScoreBridgeOMR.iss (Inno Setup, PrivilegesRequired=lowest nach %LOCALAPPDATA%\\ScoreBridgeOMR\\app) und .github/workflows/build-windows-installer.yml. Erzeugt sowohl den Benutzer-Installer (ScoreBridgeOMR-Setup-v2.0.0-x64.exe) als auch ein direkt startbares portables ZIP-Paket (ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip mit gebündeltem Node.js 22, Offline-OCR deu/eng, ScoreBridgeOMR.vbs / Start-ScoreBridgeOMR.cmd und lokalem data/-Ordner ohne Systemänderungen). Beide Varianten laden Node.js ausschließlich über HTTPS mit zwingender SHA-256-Prüfung, installieren Pakete mit npm --ignore-scripts und prüfen manifest.sha256 sowie --check.',
      acceptanceCriteria:
        'Downloads ohne passende SHA-256-Prüfsumme brechen ab; alle Verzeichnisse unter %LOCALAPPDATA%\\ScoreBridgeOMR erlauben nur dem aktuellen Windows-Benutzer und SYSTEM Zugriff; GitHub Actions erzeugt sowohl ScoreBridgeOMR-Windows-Installer (Setup .exe + .sha256) als auch ScoreBridgeOMR-Windows-Portable (Portable .zip + .sha256).',
      museScoreRef: 'installer/windows/ & .github/workflows/build-windows-installer.yml',
      updatedAt: '2026-12-24',
    },
    {
      id: 'req-18',
      code: 'REQ-018',
      title: 'Einstellungsmenü, Sprachauswahl (English / Deutsch) & MuseScore-Programmpfad',
      category: 'Qualität & UX',
      priority: 'Soll',
      status: 'Implementiert',
      description:
        'Durchgängiges Einstellungsmenü in der Desktop-App (App.tsx, gespeichert über POST /api/desktop/settings in runtime-config.json sowie localStorage) zur Umschaltung der UI-Sprache zwischen English (Standard) und Deutsch sowie zur optionalen Konfiguration des lokalen MuseScore-Programmpfads (`musescorePath`, inkl. automatischer Erkennung), ergänzt durch den Sprachdialog im Windows-Installer (ScoreBridgeOMR.iss mit ShowLanguageDialog=yes).',
      acceptanceCriteria:
        'Standardmäßig starten Desktop-App und Installer auf English; Sprache und optionaler MuseScore-Pfad werden validiert und atomar in runtime-config.json gespeichert, ohne manifest.sha256 zu verletzen.',
      museScoreRef: 'server.ts (/api/desktop/settings), installer/windows/ & src/App.tsx',
      updatedAt: '2026-12-23',
    },
  ],
  changelog: [
    {
      id: 'chg-79',
      timestamp: '2026-12-24 00:25',
      version: '2.0.0',
      summary:
        'GitHub-Actions-Workflow und Windows-Starter um ein portables, installationsfreies Windows-x64-ZIP-Paket ergänzt (zusätzlich zum Inno-Setup-Installer): (1) `installer/windows/Launch-ScoreBridgeOMR.ps1` erkennt anhand von `app\\node\\node.exe` automatisch den portablen Betrieb, speichert `runtime-config.json`, Exporte und Browser-App-Profil direkt im lokalen `data/`-Ordner des entpackten Ordners und fällt bei schreibgeschütztem Speicherort sauber auf `%LOCALAPPDATA%\\ScoreBridgeOMR\\data` zurück. (2) Neues Skript `installer/windows/build-portable.ps1` lädt portables Node.js 22 über HTTPS mit `SHASUMS256.txt`-Prüfung, installiert `tesseract.js` + `deu`/`eng` mit `--ignore-scripts`, kopiert `dist/`, `scorebridge-desktop.mjs`, `tessdata/` und Starter (`ScoreBridgeOMR.vbs` + `Start-ScoreBridgeOMR.cmd`), schreibt `manifest.sha256` und saubere `data/runtime-config.json` ohne CI-Pfade, prüft `--check` und packt `ScoreBridgeOMR-Portable-v2.0.0-win-x64.zip` samt `.sha256`. (3) `.github/workflows/build-windows-installer.yml` erstellt nun in einem Lauf beide Artifacts (`ScoreBridgeOMR-Windows-Installer` und `ScoreBridgeOMR-Windows-Portable`); `README.md`, `project-state.json` und `PRD.md` wurden synchronisiert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-78',
      timestamp: '2026-12-23 14:16',
      version: '2.0.0',
      summary:
        'Vollständige Umstellung vom MuseScore-QML-Plugin auf eine lokale Standalone-Desktop-App (v2.0.0): (1) Alle Legacy-Plugin-Dateien entfernt (`ScoreBridgeOMR.qml`, `omrBridgeCli.ts`, `pluginTemplates.ts`, `PluginStudioView.tsx`, `generate-qml.ts`, `dist-plugin/`). (2) `server.ts` um Standalone-Desktop-Betrieb (`--desktop`, `--port=0`, `--auto-exit`, `--check`, `127.0.0.1`-Host-/Origin-Prüfung), automatische MuseScore-Erkennung, `GET /api/desktop/status`, `POST /api/desktop/settings` (`uiLanguage` & `musescorePath`) und `POST /api/desktop/open-in-musescore` (atomare XML-Validierung & sicherer Start ohne Shell) erweitert; `vite` wird nur noch im Entwicklungsmodus dynamisch geladen. (3) `App.tsx`, `i18n.ts`, `PrdDocumentView.tsx` und `ConfirmedScoreWorkspace.tsx` auf die 15-Schritte-Desktop-Workbench inkl. MuseScore-Pfad-Einstellungen und direktem „In MuseScore öffnen“-Button in Schritt 15 umgestellt. (4) `npm run build:desktop`, Windows-Starter (`Launch-ScoreBridgeOMR.ps1`/`.vbs`), Inno-Setup-Desktop-Installer (`ScoreBridgeOMR-Setup-v2.0.0-x64.exe` nach `%LOCALAPPDATA%\\ScoreBridgeOMR\\app`, ohne Poppler-Download) und `.github/workflows/build-windows-installer.yml` angepasst.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-77',
      timestamp: '2026-12-23 14:03',
      version: '1.0.1',
      summary:
        'MuseScore-4-`QProcess`-Fehler (#20920/#27665) behoben, durch den `ScoreBridgeOMR.qml` trotz erfolgreichem PowerShell-Lauf (`oh-tannenbaum.pdf` in 4,1 s) fälschlich „Zeitüberschreitung: Erkennung dauerte länger als 120 Sekunden“ meldete: (1) Unter Windows schreibt `ScoreBridgeOMR.qml` (`runCliJob`) nun einen privaten JSON-Auftrag (`scorebridge-job.json`) sowie einen argumentlosen CRLF-Starter (`scorebridge-run.cmd`, `isSafeBatchPath` sperrt `%`, `^`, `!`, `<NUL` schließt stdin, stdout/stderr werden in Logdateien umgeleitet) und ruft `omrProcess.start(launcherPath)` ohne Kommandozeilen-Argumente auf; sämtliche Aufrufe (`recognize`, `set-ui-lang`, `cleanup`) laufen über `runCliJob`. (2) `omrBridgeCli.ts` unterstützt `--job=<pfad>` mit strenger Pfad-Allowlist im privaten Temp-Ordner, Symlink- und 16-KB-Prüfung, sofortigem Löschen von `scorebridge-job.json` nach dem Lesen und atomarem Schreiben von `resultPath` (`scorebridge-result.json`, `0600`). (3) `ScoreBridgeOMR.qml` liest `scorebridge-result.json` selbst bei `waitForFinished() === false`, räumt IPC-Dateien direkt nach dem Lesen auf und trennt einen sofortigen Startfehler (`startFailed`, `< 2 s`) klar von einer echten Zeitüberschreitung (`timeout`).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-76',
      timestamp: '2026-12-23 13:32',
      version: '1.0.1',
      summary:
        'Version einheitlich auf `1.0.1` erhöht (`package.json`, `ScoreBridgeOMR.qml` `v1.0.1-offline-cli`, Windows-Installer `ScoreBridgeOMR.iss` / `install-scorebridge.ps1` → `ScoreBridgeOMR-Setup-v1.0.1-x64.exe`, `README.md`, `project-state.json` und `PRD.md`), damit alle bisherigen Korrekturen (gehärtetes MuseScore-4-QML, Poppler-Digest-Fallback, Windows-`icacls`-Fix sowie gemeinsamer Offline-OCR-Worker mit Timeouts und `&&`-Button-Fix) als Release-Stand `v1.0.1` auf GitHub veröffentlicht werden können.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-75',
      timestamp: '2026-12-23 13:29',
      version: '1.0.0',
      summary:
        'Zeitüberschreitung bei der Offline-Erkennung (`oh-tannenbaum.pdf`) und Button-Beschriftung behoben: (1) Neues gemeinsames OCR-Worker-Modul `src/omr/sharedOcrWorker.ts` teilt einen einzigen Tesseract.js-Worker über Instrumenten-, Akkord- und Liedtext-OCR (statt 3 getrennter Kaltstarts), ergänzt `errorHandler`, Parameter-Diffing (inkl. explizitem Zurücksetzen von `tessedit_char_whitelist` für Liedtexte), feste Timeouts (15 s Init / 8 s Recognize) und sauberes Beenden (`terminateSharedOcrWorkers`). (2) Akkord- und Liedtext-OCR starten den Worker erst lazy nach erkannten CV-Kandidaten (`chordOcr` im Benchmark: 910 ms -> 37 ms), begrenzen Scans (`140` Akkord-Cluster, `24` Liedtext-Rettungen pro Zeile / `100` gesamt) und teilen ein 55-s-OCR-Zeitbudget; `omrBridgeCli.ts` überspringt die ungenutzte Full-Page-PNG-Base64-Vorschau (`skipPreviewDataUrl: true`, `init`: 1472 ms -> 1110 ms) und gibt `timingsMs` im JSON zurück. (3) `ScoreBridgeOMR.qml` maskiert `&` als `&&` („Lokal erkennen && importieren“), beendet überfällige Prozesse per `kill()`, erhöht das QML-Sicherheitslimit auf 120 s und zeigt gekürzte `stderr`-Diagnose bei fehlender JSON-Antwort.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-74',
      timestamp: '2026-12-23 13:07',
      version: '1.0.0',
      summary:
        'Kritischen Windows-`icacls`-Fehler in `installer/windows/install-scorebridge.ps1` behoben: Das gleichzeitige Übergeben von `/inheritance:r`, `(OI)(CI)F` und `/T` hatte die Dateirechte (DACL) aller erzeugten Dateien geleert (inkl. `install.log`, `ScoreBridgeOMR.qml`, `node.exe` und `runtime-config.json` -> „Zugriff verweigert“ & fehlgeschlagenes `--check`). `Set-PrivateUserAcl` sperrt nun zunächst ausschließlich den Ordner selbst (ohne `/T`) und setzt anschließend alle Kind-Einträge per `/reset /T` zurück, sodass Dateien sauber Vollzugriff für den aktuellen Benutzer und `SYSTEM` erben. Zusätzlich schreibt `Write-Utf8NoBom` `package.json`, `runtime-config.json` und `manifest.sha256` ohne UTF-8-BOM.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-73',
      timestamp: '2026-12-23 12:16',
      version: '1.0.0',
      summary:
        'Windows-Installer gegen lautlose Abbrüche gehärtet (`installer/windows/install-scorebridge.ps1` & `ScoreBridgeOMR.iss`): (1) `Start-Transcript` protokolliert den gesamten Installationslauf dauerhaft nach `%LOCALAPPDATA%\\ScoreBridgeOMR\\install.log`, Fehler geben Klartext + Exit-Code `1` aus. (2) `ScoreBridgeOMR.iss` prüft den Exit-Code des PowerShell-Skripts in `CurStepChanged(ssPostInstall)` und zeigt bei Fehlern eine Dialogmeldung mit Verweis auf `install.log`. (3) Wenn ein älteres Poppler-Release-Tag (`v24.08.0-0`) kein GitHub-`digest`-Feld (`sha256:`) liefert, prüft der Installer automatisch `releases/latest` über HTTPS (weiterhin mit zwingender 64-Hex-SHA-256-Prüfung vor dem Entpacken).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-72',
      timestamp: '2026-12-23 11:53',
      version: '1.0.0',
      summary:
        'MuseScore-4-Plugin-Dialog (`ScoreBridgeOMR.qml` `v1.0.0-offline-cli`) gegen leeres Fenster in MuseScore 4.0–4.6 gehärtet: (1) Top-Level-`import QtQuick.Dialogs` entfernt und `FileDialog` stattdessen lazy über `Qt.createQmlObject` geladen (Qt-6-`selectedFile` mit Fallback auf Qt-5-`fileUrl`); falls das Modul fehlt, erscheint eine klare Meldung und der Dateipfad kann direkt in das Textfeld eingefügt werden. (2) Explizite `implicitWidth`/`implicitHeight`, `SystemPalette`-Hintergrund/Textfarbe für Dunkel- und Hellmodus, `FileIO`-`onError`-Handler, `onRun`-Initialisierung sowie entkoppelte `ComboBox`-Synchronisation (`syncSelectors`) ergänzt. (3) Variablen-Shadowing (`tr` -> `trimmedRoot`) in `loadRuntimeConfig()` beseitigt und `dist-plugin/ScoreBridgeOMR.qml` neu erzeugt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-71',
      timestamp: '2026-12-23 11:38',
      version: '1.0.0',
      summary:
        'GitHub-Actions-Workflow für den Windows-Installer (`.github/workflows/build-windows-installer.yml`) repariert: (1) `npm install --legacy-peer-deps --ignore-scripts --no-audit --no-fund` behebt den Peer-Dependency-Konflikt (`ERESOLVE`) zwischen `vite@8` und `esbuild@0.25`. (2) `actions/checkout@v6`, `actions/setup-node@v6` (`package-manager-cache: false`) und `actions/upload-artifact@v6` beheben die Node.js-20-Deprecation-Warnungen. (3) Inline-`tsx -e`-Aufruf durch `scripts/generate-qml.ts` ersetzt und `ISCC.exe`-Suche inkl. Exit-Code-Prüfung abgesichert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-70',
      timestamp: '2026-12-23 11:27',
      version: '1.0.0',
      summary:
        'Englische `README.md` im Projekt-Hauptverzeichnis für GitHub angelegt (Funktionsumfang, Windows-Installer & SHA-256-Prüfung, GitHub-Actions-Build, manuelle Installation, CLI-Parameter, Sicherheitskonzept und Ordnerstruktur).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-69',
      timestamp: '2026-12-23 11:25',
      version: '1.0.0',
      summary:
        'Erstveröffentlichungs-Basis (`1.0.0`) für den initialen GitHub-Commit vereinheitlicht: `package.json`, `ScoreBridgeOMR.qml` (`v1.0.0-offline-cli`), Windows-Installer (`ScoreBridgeOMR.iss` / `install-scorebridge.ps1` `1.0.0` → `ScoreBridgeOMR-Setup-v1.0.0-x64.exe`), `project-state.json` und `PRD.md` tragen einheitlich Version `1.0.0`.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-68',
      timestamp: '2026-12-23 11:22',
      version: '5.0.14',
      summary:
        'Navigationsansichten „Requirements Project“ (`RequirementsProjectView.tsx`) und „Git Graph“ (`GitGraphView.tsx`) samt zugehörigem Server-Endpunkt `GET /api/git/graph`, Hilfsfunktionen (`buildGitGraphFromCli`/`buildGitGraphFromChangelog`) und ungenutzten Typen entfernt. `PRD.md` und `project-state.json` bleiben erhalten.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-67',
      timestamp: '2026-12-23 11:05',
      version: '5.0.13',
      summary:
        'Einstellungsmenü & Sprachauswahl (English / Deutsch, Standard: English) inkl. Installer-Sprachwahl (`REQ-018`): (1) `src/plugin/omrBridgeCli.ts` unterstützt `uiLanguage` (`en` | `de`, Standard `en`) in `runtime-config.json`, prüft und speichert Änderungen atomar über `--set-ui-lang=en|de` und liefert `uiLanguage` im `--check`-Selbsttest. (2) `ScoreBridgeOMR.qml` (`v2.3.0-offline-cli`) ergänzt einen `Settings`-/„Einstellungen“-Bereich mit Live-Sprachumschaltung (`English` / `Deutsch`, Standard `English`), BOM-sicherem Lesen von `runtime-config.json` und persistenter Speicherung über `--set-ui-lang=`. (3) Windows-Installer (`installer/windows/ScoreBridgeOMR.iss` v2.3.0 & `install-scorebridge.ps1`) aktiviert den Sprachdialog während der Installation (`ShowLanguageDialog=yes`, English als Standard vor Deutsch), übersetzt Fortschrittsmeldungen, übergibt `-UiLanguage` in `runtime-config.json` und beschränkt `manifest.sha256` auf die unveränderlichen Code-Dateien (`ScoreBridgeOMR.qml`, `omr-bridge-cli.mjs`), damit Sprachänderungen `--check` nicht fehlschlagen lassen. (4) Die Web-Oberfläche (`src/utils/i18n.ts`, `src/App.tsx`, `src/components/PluginStudioView.tsx`, `server.ts`) bietet ein neues Einstellungsmenü in der Kopfzeile (sowie im mobilen Menü) und im Plugin-Konfigurator mit `English` (Standard) / `Deutsch`.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-66',
      timestamp: '2026-12-21 16:16',
      version: '5.0.12',
      summary:
        'Sicherheitshärtung von Plugin/CLI & gehärteter Windows-Installer (`REQ-017`): (1) `src/plugin/omrBridgeCli.ts` prüft Datei-Signaturen (Magic-Bytes für `%PDF-`, PNG, JPEG) sowie Raster-PNG-Dimensionen (max. 12 000 px / 40 MP), startet Poppler mit minimalem `env` und `windowsHide: true`, nutzt einen privaten Temp-Ordner (`%LOCALAPPDATA%\\ScoreBridgeOMR\\tmp`), erzwingt eine strenge Pfad-Allowlist für `nodePath`/`popplerPath` (ohne `Downloads`/`Temp`), ergänzt sofortiges Aufräumen (`--cleanup=`), streift optionale UTF-8-BOMs (PowerShell 5.1) und prüft im `--check`-Modus optional `manifest.sha256`. (2) `ScoreBridgeOMR.qml` (`v2.2.0-offline-cli`) sperrt `Downloads`/`Temp` in `isSafeNodeBinary`, prüft Ausgabepfade streng gegen `tempHelper.tempPath()` und `runtime-config.json` (`tempRoot`) ohne `8.3`-Lockerung und räumt exportierte MusicXML-Ordner 1,5 s nach `readScore()` per `--cleanup=` sofort auf. (3) Neues Windows-Installer-Paket unter `installer/windows/` (`install-scorebridge.ps1`, `uninstall-cleanup.ps1`, `ScoreBridgeOMR.iss`) + GitHub-Actions-Workflow (`.github/workflows/build-windows-installer.yml`): HTTPS-only-Downloads mit zwingender SHA-256-Prüfung, `npm --ignore-scripts`, `icacls`-Benutzer-ACLs, `runtime-config.json`, `manifest.sha256` und `.exe.sha256`.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-65',
      timestamp: '2026-12-21 15:58',
      version: '5.0.11',
      summary:
        'Plugin & Offline-CLI fit für Windows-Installer gemacht (4 Anpassungen): (1) Neues `src/plugin/omrBridgeCli.ts` plus `npm run build:plugin` (`esbuild`) erzeugt ein eigenständiges JavaScript-Bundle `dist-plugin/omr-bridge-cli.mjs` (ohne TypeScript-Imports zur Laufzeit, `--external:tesseract.js`). (2) Neues gemeinsames Modul `src/omr/tessdataResolver.ts` bindet Deutsch + Englisch (`deu+eng`, `deu`, `eng`) für `lyricOcr.ts`, `chordSymbolOcr.ts` und `instrumentNameOcr.ts` rein offline mit flexibler Pfadauflösung (`SCOREBRIDGE_TESSDATA_DIR`, `<Plugin-Ordner>/tessdata`, `<Plugin-Ordner>/node_modules`, `cwd`) ein. (3) Geführte Offline-OMR-Pipeline inkl. Instrumenten-, Akkord- und Liedtext-OCR (`--ocr=`, `--lyric-lang=`, `--page=`) sowie `--check`-Selbsttest für den Installer direkt in `omrBridgeCli.ts` angebunden. (4) `ScoreBridgeOMR.qml` (`v2.1.0-offline-cli`) und CLI lesen optionale `runtime-config.json` (`nodePath`, `popplerPath`, `tessdataDir`, `defaultLyricLang`), ergänzen OCR-/Sprachsteuerung im Plugin-Dialog, erkennen Windows-Poppler-Pfade (inkl. WinGet) und normalisieren Windows-Temp-Pfade inkl. Laufwerksbuchstaben und 8.3-Kurzpfaden.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-64',
      timestamp: '2026-12-21 15:52',
      version: '5.0.10',
      summary:
        'Sprach-Dropdown für die Offline-Liedtext-OCR in Schritt 14 („Liedtext“): (1) `@tesseract.js-data/eng` zusätzlich zu `@tesseract.js-data/deu` lokal eingebunden. (2) `src/omr/lyricOcr.ts` unterstützt nun `deu+eng` (Standard), `deu` und `eng` rein offline mit eigenem Worker-Cache pro Sprache und privatem kombinierten `scorebridge-tessdata-deu-eng`-Temp-Ordner (`0700` / Dateien `0600`) für `deu+eng`. (3) `POST /api/omr/guided/lyrics` (`server.ts`) validiert den optionalen Parameter `language` gegen eine feste Allowlist (`deu+eng` / `deu` / `eng`). (4) Neues kompaktes **Sprache**-Dropdown (`Auto (Deutsch + Englisch)` / `Deutsch` / `Englisch`) direkt über „Liedtext suchen“ in Schritt 14 (`GuidedOmrWorkspace.tsx`).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-63',
      timestamp: '2026-12-21 15:41',
      version: '5.0.9',
      summary:
        'Veröffentlichungsmodell verbindlich festgehalten: ScoreBridge OMR wird ausschließlich als lokales Offline-Plugin für MuseScore (`ScoreBridgeOMR.qml` + `omr-bridge-cli.mjs`) veröffentlicht; eine öffentlich zugängliche Webanwendung ist ausdrücklich nicht vorgesehen. Ergänzt in Vision, Systemarchitektur, nicht-funktionalen Anforderungen (Nr. 6) sowie als neue Anforderung `REQ-016` im Anforderungsprojekt und `PRD.md`.',
      author: 'ScoreBridge Studio',
    },
    {
      "id": "chg-62",
      "timestamp": "2026-12-21 15:36",
      "version": "5.0.8",
      "summary":
        "Zweite Sicherheitsprüfung (gesamte Anwendung & Einmal-CLI) und Härtung: (1) Schutz vor überdimensionierten Bild-/Dekomprimierungs-Bomben in `src/omr/classicalOmr.ts` und `src/omr/guidedClassicalOmr.ts` (25 MB Dateilimit, PNG-`IHDR`-Vorabprüfung auf max. 12 000 px / 40 MP, `jpeg-js`-Speicher- und Auflösungslimits). (2) `src/utils/musicXmlBuilder.ts` entfernt unzulässige XML-Steuerzeichen und prüft Dynamiken, Notentypen, Bögen, Hälse, Silbentypen, Tonnamen und Taktnummern gegen feste Allowlists bzw. Grenzen. (3) `src/utils/pluginTemplates.ts` (`ScoreBridgeOMR.qml` `v2.0.1-offline-cli` & `omr-bridge-cli.mjs`) blockiert `<!ENTITY`- und interne `<!DOCTYPE ... [`-Deklarationen vor der Übergabe an MuseScore, begrenzt `--input=` auf 4096 Zeichen, verschärft die Cleanup-RegEx für `scorebridge-out-*` und verifiziert in QML, dass Ausgabepfade tatsächlich im OS-Temp-Ordner (`tempHelper.tempPath()`) ohne `..` liegen. (4) `server.ts` setzt sichere Antwort-Header (`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, ohne `X-Powered-By`), prüft Bild-MIME/Größe (max. 20 MB), validiert `PUT /api/project` (Schema, max. 2 MB PRD, 200 Anforderungen, 500 Changelog-Einträge, `http`/`https`-Repo-URL), filtert unsichere Objekt-Schlüssel (`__proto__`/`constructor`/`prototype`), ergänzt `timeout: 5000` für `git`-Aufrufe, sperrt Dotfiles im statischen Verzeichnis und gibt bei internen `500`-Fehlern keine Detailpfade mehr aus.",
      "author": "ScoreBridge Studio",
    },
    {
      id: 'chg-61',
      timestamp: '2026-12-21 15:32',
      version: '5.0.7',
      summary:
        'Umstellung des MuseScore-Plugins auf direkten Einmal-CLI-Aufruf ohne offenen Netzwerkport (strikte Benutzer-Isolation): (1) `omr-bridge-server.mjs` wurde durch `omr-bridge-cli.mjs` ersetzt — kein HTTP-Server, kein TCP-Port, kein Hintergrunddienst und kein `--token=` in der Prozessliste mehr. Beide Modi (Classical-CV & Audiveris-CLI) laufen einmalig mit den Rechten des ausführenden Benutzers, schreiben MusicXML in einen privaten Temp-Ordner (`0700` / Datei `0600`), liefern genau eine JSON-Zeile auf `stdout`, beenden sich sofort danach und räumen veraltete eigene Temp-Ordner (> 5 Min.) automatisch auf. (2) `ScoreBridgeOMR.qml` (`v2.0.0-offline-cli`) entfernt sämtliche `XMLHttpRequest`-, Health-, Heartbeat- und Endpoint-Elemente, startet `omr-bridge-cli.mjs` direkt über `QProcess` (`waitForFinished(90000)` nach kurzem `launchTimer`), prüft alle Pfade und den zurückgelieferten `scorebridge-out-.../score.musicxml`-Pfad und importiert direkt via `readScore`. (3) `PluginStudioView.tsx`, `PrdDocumentView.tsx` und Installationsanleitung auf `omr-bridge-cli.mjs` umgestellt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-60',
      timestamp: '2026-12-21 15:05',
      version: '5.0.6',
      summary:
        'Sicherheitsprüfung & Härtung von MuseScore-Plugin und Offline-Bridge: (1) `src/utils/pluginTemplates.ts` validiert und begrenzt sämtliche Konfigurationswerte (`bridgeEndpoint` nur Loopback-HTTP `127.0.0.1`/`localhost`/`[::1]` mit gültigem Port, `dpiTarget` `72–600`, `engineMode`-Allowlist) und serialisiert QML-Strings sicher über `JSON.stringify`. (2) `omr-bridge-server.mjs` (Classical-CV & Audiveris-CLI) prüft `Host`-Header, lehnt Browser-`Origin`/`Sec-Fetch-Site`-Anfragen ab, erzwingt `X-ScoreBridge-Client: musescore-qml` sowie konstanten Token-Abgleich (`X-ScoreBridge-Token` via `--token=` bzw. `SCOREBRIDGE_TOKEN`), setzt `X-Content-Type-Options: nosniff` / `Cache-Control: no-store`, limitiert Anfrage-/Datei-/Ausgabegrößen (25 MB / 50 MB / 20 MB), validiert Dateipfade gegen Allowlist (`.png`, `.jpg`, `.jpeg`, `.pdf`), Steuerzeichen und führendes `-`, nutzt isolierte `mkdtempSync`-Temp-Ordner mit `finally`-Cleanup sowie Prozess-Timeouts (30 s / 60 s) und liest im Audiveris-Modus ausschließlich verifizierte `.musicxml`/`.xml`-Dateien innerhalb des Ausgabeverzeichnisses. (3) `ScoreBridgeOMR.qml` (`v1.4.1-offline`) prüft Loopback-URL, `bridgeScriptPath`, URI-Dekodierung und MusicXML-Antwort vor `readScore`. (4) `PluginStudioView.tsx` validiert den GitHub-Link (`http`/`https`, `noopener noreferrer`), warnt bei nicht-lokalen Bridge-URLs und begrenzt DPI-Eingaben.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-59',
      timestamp: '2026-12-21 14:40',
      version: '5.0.5',
      summary:
        'Automatischer Start & Stop der Offline-Bridge direkt aus dem MuseScore-Plugin: (1) `ScoreBridgeOMR.qml` (`v1.4.0-offline`) prüft beim Öffnen über `GET /health`, ob die lokale Bridge bereits läuft, startet `omr-bridge-server.mjs --auto-exit` bei Bedarf automatisch über `QProcess`, sendet alle 8 s einen Heartbeat (`POST /heartbeat`) und beendet die Bridge beim Schließen/Abbrechen/Importabschluss automatisch über `POST /shutdown` (per Checkbox abschaltbar). (2) `omr-bridge-server.mjs` (Classical-CV & Audiveris-CLI) unterstützt `/health`, `/heartbeat`, `/shutdown`, automatisches Beenden nach 25 s ohne Plugin-Heartbeat im `--auto-exit`-Modus (z. B. wenn MuseScore direkt geschlossen wird) sowie zuverlässiges Aufräumen temporärer Poppler-/Audiveris-Dateien. (3) Installationsanleitung aktualisiert (beide Dateien nebeneinander ablegen, kein manuelles Starten mehr nötig).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-58',
      timestamp: '2026-12-21 14:32',
      version: '5.0.4',
      summary:
        'Schritte 8 & 9 zusammengefasst (15-Schritte-Workflow) & automatisches Scrollen der Schritt-Tableiste: (1) Die bisherigen Schritte 8 („Notenwert“) und 9 („Punktierungen“) wurden in einem gemeinsamen Schritt 8 („Notenwert & Punktierungen“) zusammengeführt — automatische Erkennung kettet die Punktierungserkennung direkt an Notenwert/Balken an, Punktierungen erscheinen aktiv im Canvas und sind sowohl in der Notenauswahl als auch im `+`-Werkzeug (`Behalten / Ohne / · / ··` inkl. violetter Vorschau) editierbar. Alle Folgeschritte rücken auf 9 Pausen, 10 Bögen, 11 Vorzeichen, 12 Akkorde, 13 Kontrolle, 14 Liedtext und 15 Partitur vor. (2) Die horizontale Schritt-Breadcrumb-Leiste (inline und im Fullscreen) scrollt beim Schrittwechsel automatisch nach links oder rechts, bis der aktive Schritt-Tab vollständig sichtbar ist.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-57',
      timestamp: '2026-12-21 14:20',
      version: '5.0.3',
      summary:
        'Schritt 15 („Liedtext“): 1:1-Silbenzuordnung ohne Duplikate & bearbeitbares Strophentext-Fenster mit Zahlen-Tabs: (1) Offline-Liedtexterkennung (`src/omr/lyricOcr.ts` + `src/utils/lyricSyllableParser.ts`) zerlegt zusammengefasste OCR-Zeilenwörter (z. B. `Tan-nen-baum`) zunächst an Leerzeichen und Bindestrichen in Einzelsilben (Satzzeichen bleiben an ihrer Silbe, z. B. `o,`, `ter.`) und weist jede Silbe strikt 1:1 von links nach rechts genau einem CV-Token und einem Noten-Slot zu (`usedTokenIndices` / `usedSlotIndices`), sodass keine Silbe mehr doppelt erscheint. (2) Neues bearbeitbares Fenster „Strophentext bearbeiten“ im rechten Menü von Schritt 15 mit reinen Zahlen-Tabs (`1`, `2`, `3`, …) zum Wechseln zwischen den Strophen, Live-Silbenzähler, `Zurücksetzen` und `Übernehmen` (`Strg+Enter`) — schreibt geänderten Fließtext inkl. Silbentrennung direkt 1:1 auf die Noten-Slots der jeweiligen Strophenzeilen (mit Undo-Historie). (3) Das bisherige `Zeilenauswahl`-Button-Menü samt scrollbarer Silbenliste wurde dafür aus dem rechten Menü entfernt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-56',
      timestamp: '2026-12-21 00:35',
      version: '5.0.2',
      summary:
        'Schritte 13 & 15 Feinschliff (Suchbereich-Startzustand, Sperre, Mehrfachauswahl, Silbentrennung & OCR-Qualität): (1) Schritte 13 („Akkorde“) und 15 („Liedtext“) starten nun automatisch mit aktivem Suchbereich-Modus; der aktive Button heißt „Suchbereich bestätigen“. (2) In Schritt 13 sind Akkordsymbole während der Suchbereich-Bearbeitung vollständig gesperrt und nicht klickbar, sodass Klicks im Suchbereich ausschließlich den Bereich verschieben. (3) Der automatische Liedtext-Suchbereich hält nun strikten Abstand unterhalb der Notenlinien ein und maskiert Notenköpfe, Hälse, Balken, Bögen, Taktstriche sowie Header-Symbole gegen Überlappung (`Math.max`-Fix in `lyricOcr.ts`). (4) Zweistufige Offline-Liedtext-OCR (`PSM.SINGLE_LINE` + `PSM.SINGLE_WORD`-Rettung ohne einschränkende Whitelist, korrigierter x-Höhen-Buchstabenfilter für `o`, `n`, `u`, `r`, `e`, `z` und kollisionsfreie Links-nach-Rechts-Slot-Zuordnung) erhöht die Silben-Trefferquote deutlich. (5) Silbentrennung folgt nun analog zu MuseScore rein nachgestellten Bindestrichen (`Tan-`, `nen-`, `baum` statt `-nen-`). (6) In Schritt 15 bleiben Zeilen- und Zuordnungs-Buttons auch während „Suchbereich bestätigen“ bedienbar; Mehrfachauswahl bei `Str. 1–4` und `1.–3. Mal` erfordert nun `Strg+Klick` (einfacher Klick setzt exklusiv). (7) Textzeilen lassen sich im Blatt und im Menü per Klick / `Strg+Klick` / `Shift+Klick` / „Alle wählen“ mehrfach auswählen, gemeinsam in Y verschieben, löschen und mit Strophen/Wiederholungen belegen (inkl. Teilauswahl-Anzeige).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-55',
      timestamp: '2026-12-20 06:35',
      version: '5.0.1',
      summary:
        'Schritt 15 („Liedtext“) — Tabellen-Layout, reine Inline-Texteingabe & zeilenunterteilte Suchbereiche: (1) Liedtexte werden je Notenzeile als Tabelle aus Noten-Slots (Spalten) und Strophen-/Wiederholungszeilen dargestellt — Leerzellen bleiben unschattiert, Strophen-/Wiederholungslabel stehen links am Zeilenbeginn, die oberste Zeile führt eine senkrechte Verbindungslinie zur Note, und aktive Eingabezelle samt Linienanker werden rot markiert. (2) Texteingabe erfolgt ausschließlich inline per Klick in eine Zelle (`-` trennt und springt automatisch zur nächsten Note, `Tab`/`Pfeile`/`Enter`/`Esc`); alle Zeilen-, Strophen- (`Str. 1–4` mehrfach aktivierbar) und Wiederholungszuordnungen (`Alle / 1. Mal / 2. Mal / 3. Mal`, `+ Zeile darüber/darunter`, `Zeile weg`) liegen ohne Inline-Popover im rechten Schritt-Menü. (3) Der Liedtext-Suchbereich findet gedruckte Textzeilen per 2D-Komponenten-Clustering automatisch (inkl. Aussparung benachbarter Akkordsymbole), zeigt erkannte Textzeilen direkt als einzeln in Y verschiebbare Streifen (`LyricRowBand`) im Suchbereich, erlaubt Mehrfachauswahl von Suchbereichen (Klick/Strg/Shift-Rahmen/Strg+A) zur synchronen Bearbeitung und sperrt während „Suchbereich anpassen“ die Elementbearbeitung. (4) `guidedScoreBuilder.ts` dedupliziert MusicXML-`<lyric number="...">`-Ebenen pro Zeile, sodass auch Wiederholungszeilen derselben Strophe kollisionsfrei exportiert werden.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-54',
      timestamp: '2026-12-20 06:00',
      version: '5.0.0',
      summary:
        'Neuer Branch `feature/lyrics-v5` (Major-Version v5.0.0) — Offline-Liedtext-Erkennung (Schritt 15) inkl. Mehrstrophigkeit & anpassbarem Suchbereich: (1) Neuer Schritt 15 „Liedtext“ direkt nach Schritt 14 („Kontrolle“); die bestätigte Partitur ist nun Schritt 16 (16-Schritte-Workflow). (2) Neues Offline-OCR-Modul `src/omr/lyricOcr.ts` und Endpunkt `POST /api/omr/guided/lyrics` erkennen mit klassischer 2D-Zeilengruppierung und lokalem `@tesseract.js-data/deu` mehrere Strophenzeilen unterhalb jeder Notenzeile, verknüpfen Umlaut-/i-Punkte, werten Silbentrennstriche (`begin` / `middle` / `end` / `single`) sowie Extender (`_`) über `src/utils/lyricSyllableParser.ts` aus und verankern Silben an der passenden Note. (3) Analog zu den Akkordsymbolen lässt sich der Liedtext-Suchbereich unter jeder Notenzeile per Maus verschieben und in der Höhe skalieren („Suchbereich anpassen“ / „Auto“). (4) Im Überlagerungs-Editor sind Silben frei in X/Y-Richtung verschiebbar, per `+`-Werkzeug pro aktiver Strophe (1–4) mit direkter Inline-Eingabe ergänzbar und streng nach der 5-Farben-Konvention markiert. (5) `guidedScoreBuilder.ts`, `musicXmlBuilder.ts` (`<lyric number="..."><syllabic>...</syllabic><text>...</text>`) und `SheetMusicSvg.tsx` unterstützen beliebig viele Strophen durchgängig.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-53',
      timestamp: '2026-12-20 05:14',
      version: '4.0.5',
      summary:
        'UX & Konsistenz für Seitenmenü, Schritte 13–15: (1) Rechtes Schritt-Menü ist nun auch außerhalb des Fullscreen-Modus (unterhalb des Schritt-Breadcrumbs) ein- und ausklappbar (inkl. Schritt 15 „Partitur“); die Navigationstasten „zurück“ und „weiter“ sind fest am unteren Menü-Rand fixiert. (2) In Schritt 14 („Kontrolle“) schaltet ein Mausklick auf Schlüssel, Tonart, Taktart oder Akkord im Blatt automatisch auf den passenden Kopfdaten-Tab um. (3) Schritt 13 („Akkorde“) folgt nun strikt der 5-Farben-Konvention (vorherige Ebenen inkl. Einzelnoten-Vorzeichen blau, Suchbereiche und Akkord-Chips grün, ausgewählt rot, Inline-Vorschau violett). (4) In Schritt 14 („Kontrolle“) bietet „Stimmen-Filter im Editor“ einen Umschalter „Filter | Highlight“ — im Highlight-Modus bleiben alle Stimmen voll sichtbar, während die gewählte Stimme grün hervorgehoben wird. (5) Akkordsymbole werden nur beim Klick auf eine Note im Suchbereich zentriert; beim Klick auf freien Raum über der Notenzeile werden sie exakt an der Klick-Position hinzugefügt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-52',
      timestamp: '2026-12-20 04:52',
      version: '4.0.4',
      summary:
        'Schritt 13 („Akkorde“) Feinschliff: (1) Beim Hinzufügen eines Akkordsymbols durch Klick auf eine Note (`+`-Werkzeug) werden Vorschau und Chip vertikal mittig im jeweiligen Akkord-Suchbereich der Notenzeile platziert (individuell angepasster oder Standard-Suchbereich). (2) Der redundante Bereich „Akkord bearbeiten“ wurde aus dem Schritt-13-Seitenmenü entfernt; die Bearbeitung erfolgt einheitlich inline per Doppelklick auf den Chip (oder Listeneintrag).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-51',
      timestamp: '2026-12-20 04:50',
      version: '4.0.3',
      summary:
        'Geklammerte Akkordsymbole, X/Y-Verschiebung & Taktkontrollfelder in Schritten 8–10: (1) Neues Feld `parenthesized?: boolean` an `GuidedHarmonyItem` und `OmrHarmony`: `chordSymbolParser.ts` erkennt ausgewogene äußere Klammern (`(Gm)`, `( Gm )`, `[Am7]`, `(C(add9))`), `chordSymbolOcr.ts` behält freistehende äußere Klammer-Komponenten in `parenBoxes` und markiert eingeschlossene Akkorde automatisch als geklammert (z. B. `(Gm)` statt `Gm`), `musicXmlBuilder.ts` exportiert MusicXML-4.0-`<level parentheses="yes"/>`, und `SheetMusicSvg.tsx` rendert Klammern mit. In Schritt 13 und Schritt 14 (Tab „Akkorde“) lassen sich Klammern sowohl per Eingabe `(Gm)` als auch per `( )`-Toggle-Button umschalten. (2) Akkordsymbol-Chips im Überlagerungs-Editor sind nun frei in X- und Y-Richtung oberhalb der Notenzeile verschiebbar (`cursor: move`). (3) In den Schritten 8 („Notenwert“), 9 („Punktierungen“) und 10 („Pausen“) werden die Taktkontrollfelder (`3/3` etc.) nun ebenfalls über den Takten angezeigt — ohne die Takt-Liste im rechten Seitenmenü.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-50',
      timestamp: '2026-12-20 04:36',
      version: '4.0.2',
      summary:
        'Schritt 13 („Akkorde“) `+`-Werkzeug & Inline-Bearbeitung im Überlagerungs-Editor: (1) Klicks mit dem `+`-Werkzeug auf Notenköpfe fügen in Schritt 13 jetzt direkt ein Akkordsymbol (verankert an genau dieser Note, inkl. violetter Akkord-Hover-Vorschau) statt eines Vorzeichens hinzu; alle `activeStep === 11`-Guards (Stempel, Auswahl, Radierer, Shift-Rahmen, Tooltips) respektieren `!isHarmonyMode`. (2) Doppelklick auf einen Akkord-Chip im Überlagerungs-Editor (Schritt 13 & Schritt 14 Tab „Akkorde“, zuverlässig trotz SVG-Pointer-Capture) öffnet direkt eine Inline-Eingabe am Chip (`Enter` = Übernehmen, `Esc` = Abbrechen). (3) Nach dem Hinzufügen eines neuen Akkordsymbols ist die Inline-Eingabe sofort aktiv und fokussiert, mit komplett markiertem Voreinstellungs-Text zum direkten Überschreiben. (4) `Entf`/Backspace und `Esc` in Schritt 13 beziehen sich nun ebenfalls auf ausgewählte Akkordsymbole.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-49',
      timestamp: '2026-12-20 04:15',
      version: '4.0.1',
      summary:
        'Offline-Akkordsymbol-Erkennung (2D-Zeilentrennung & eigener Schritt 13): (1) `src/omr/chordSymbolOcr.ts` nutzt nun eine echte 2D-Komponenten- und Zeilengruppierung über den dynamischen Suchbereich oberhalb jeder Notenzeile (bis zum Weißraum-Graben unterhalb etwaiger Liedtexte der Vorzeile). Damit werden vertikal gestapelte Ebenen (z. B. `( Gm )` / `C7` über Fingersätzen `4` / `-1`) zuverlässig getrennt, ohne Systeme ohne Fingersätze zu beeinträchtigen. (2) Erweiterte OCR-Zeichenliste, Klammer-Bereinigung im Parser (`( Gm )` → `Gm`, `[Am7]` → `Am7`, interne Klammern wie `C(add9)` bleiben erhalten), Fingersatz-/Zahlenfilter und Konfidenzschutz verhindern Fehldeutungen wie `-1` → `A`. (3) Akkord-Chips sitzen nun auf ihrer tatsächlichen OCR-Höhe. (4) Optionale Werkzeuge „Suchbereich anpassen“ (Maus-Verschiebung & obere/untere Kanten-Skalierung je Zeile) und „Akkorde suchen“ (verwendet manuelle Suchbereiche) ergänzt. (5) Akkorderkennung als eigener Schritt 13 („Akkorde“) direkt nach Schritt 12 („Vorzeichen“); Kontrolle ist nun Schritt 14 (inkl. integriertem Tab „Akkorde“ unter Kopfdaten korrigieren) und Partitur Schritt 15.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-48',
      timestamp: '2026-12-20 01:44',
      version: '4.0.0',
      summary:
        "Neuer Branch `feature/chord-symbols-v4` — Phase 1: Offline-Akkordsymbol-Erkennung (DE/EN & ♯/♭) inkl. MusicXML-4.0-`<harmony>`-Export: (1) Neuer Parser `src/utils/chordSymbolParser.ts` unterstützt deutsche (`H`/`B`, `h`/`hm`, `Fis`/`Cis`/`Es`/`As`/…) und englische (`B`/`Bb`, `Bm`) Schreibweise, ASCII/Unicode-Vorzeichen (`#`/`♯`, `b`/`♭`), gängige Erweiterungen (`°`, `ø`, `Δ`, `maj`, `min`, `m`, `sus`, `add`, `5`, `6`, `7`, `9`) sowie Slash-Bass (`/F#`, `/B`, `/H`) inkl. automatischer Notationserkennung (`auto` / `de` / `en`). (2) Offline-OCR-Modul `src/omr/chordSymbolOcr.ts` nutzt lokal `@tesseract.js-data/deu` ohne Netzwerkzugriffe und maskiert Notenhälse oberhalb der Notenlinien; angebunden über `POST /api/omr/guided/harmonies`. (3) `musicXmlBuilder.ts` exportiert taktsynchrone MusicXML-4.0-`<harmony>`-Elemente; `SheetMusicSvg.tsx` rendert Akkordsymbole über der Zeile. (4) Im Schritt Kontrolle (13) steht der optionale Bereich „Akkorde“ mit `Auto / DE (H/B) / EN (B/Bb)`-Umschalter, Offline-OCR-Start, Inline-Bearbeitung, horizontal verschiebbaren Overlay-Chips mit Ankerlinie zur Zielnote und Undo/Redo bereit. Liedtexte folgen als Phase 2.",
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-47',
      timestamp: '2026-12-20 01:28',
      version: '3.0.10',
      summary:
        "Exakte zeilenweise `[`-Klammererkennung innerhalb gemischter Akkoladen: (1) `hasStraightOuterBracketBetween` prüft pro benachbartem Systempaar, ob tatsächlich eine durchgehende gerade Außenklammer `[` mit Weißraum-Abstand zur dünnen Systemlinie vorliegt. Ungeklammerte Zeilen innerhalb derselben Akkolade (z. B. Alt oder Glockenspiel zwischen Klavier `{` und Streichern `[`) behalten `staffGroupType: 'single'` statt pauschal `'bracket'` zu erhalten. (2) `normalizeAccoladeSystems`, die grünen Klammer-Overlays (`GuidedOverlayCanvas`) und die Schritt-2-Akkoladenliste respektieren `'single'` innerhalb von Akkoladen, sodass `<part-group>` im MusicXML-Export nur noch die tatsächlich geklammerten Zeilen umfasst.",
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-46',
      timestamp: '2026-12-20 01:17',
      version: '3.0.9',
      summary:
        'Schlüsselerkennung, Header-Korrektur in Kontrolle & einheitliche Navigation: (1) `detectGuidedStep8Clefs` nutzt nun 2D-Komponenten-Gruppierung inkl. Klammerhaken-Filterung am linken Systemrand, struktureller Violin-/Bass-/Altschlüssel-Bewertung und gemessener `width` (für Rahmen, Header-Maskierung und nachgelagerte Tonart-/Taktangaben-Scans). (2) Authentisches SMuFL-Altschlüssel-Icon (C-Schlüssel mit Doppelbalken und symmetrischen Bögen). (3) Tonart-Steuerung auf ♭/♯-Iconleiste mit Spinbutton (`-7`..`+7`, b = negativ) umgestellt. (4) Schritte 4 (Notenschlüssel), 5 (Tonart) und 6 (Taktangabe) haben nun `← Vorherige` / `Nächste →`-Buttons. (5) Im Schritt Kontrolle (13) lassen sich Notenschlüssel, Tonart und Taktangabe direkt je Zeile oder für alle Zeilen korrigieren. (6) Der „abschließen & weiter“-Button wurde durch das Button-Paar `← zurück` / `weiter →` ersetzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-45',
      timestamp: '2026-12-19 05:45',
      version: '3.0.8',
      summary:
        'Taktangaben-Erkennung, verschiebbare Header-Rahmen & Notenschlüssel-Iconleiste: (1) Schritt 6 („Taktangabe“) scannt nun jede Notenzeile einzeln auf gedruckte Taktangaben (inkl. Taktwechsel zwischen Zeilen und `<attributes><time>` im MusicXML-Export), trennt Ziffer `4` über eine echte 2D-Geometrieprüfung (obere-linke Schräge, linke Taille, Querbalken, unterer offener Fuß vs. geschlossener Bogen bei `3`) zuverlässig von `3` und erkennt Common/Cut-Time (`C` / `ℂ`). (2) Die Rahmen für Notenschlüssel (Schritt 4), Tonart-Vorzeichen (Schritt 5, Körper zusätzlich zur Ränderskalierung) und Taktangaben (Schritt 6) sind entlang der Notenlinien horizontal verschiebbar (inkl. Neigungsanpassung, Mehrfachauswahl & Undo/Redo). (3) In Schritt 4 ersetzen interaktive SVG-Iconleisten für Violinschlüssel, Bassschlüssel und Altschlüssel sämtliche Notenschlüssel-Dropdowns.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-44',
      timestamp: '2026-12-19 05:26',
      version: '3.0.7',
      summary:
        'Tonart-Erkennung & Rahmenhandling (Schritt 5) verbessert: (1) `detectGuidedKeySignatures` nutzt nun echte 2D-Komponenten zwischen Schlüssel und Taktangabe bzw. bis `14 × Linienabstand`, führt durch Linienentfernung getrennte `♯`-Hälften auf gleicher Tonhöhe wieder zusammen, akzeptiert auch schmale `♭`-Zeichen (`>= 0,20 × Linienabstand`) und überspringt kleine Störpixel statt vorzeitig abzubrechen. (2) Manuelle Tonart-Änderungen im Menü passen die Rahmenbreite (`endX`) automatisch proportional zur Vorzeichenanzahl an. (3) Im Überlagerungs-Editor besitzt jeder Tonart-Rahmen nun ziehbare Links-/Rechts-Griffe (inkl. Undo/Redo) für exakte Header-Ausmaskierung in den Folgeschritten.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-43',
      timestamp: '2026-12-19 05:20',
      version: '3.0.6',
      summary:
        'Schritt 4 („Notenschlüssel“) um eine Sammelauswahl ergänzt: Über das gemeinsame Dropdown „Für alle Zeilen übernehmen“ bzw. „Für ausgewählte Zeilen übernehmen (N)“ lassen sich Notenschlüssel analog zu Schritt 5 („Tonart“) für alle oder nur die markierten Notenzeilen gleichzeitig ändern (inkl. ehrlicher Anzeige unterschiedlicher Werte bei gemischten Schlüsseln).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-42',
      timestamp: '2026-12-19 05:05',
      version: '3.0.5',
      summary:
        'Workflow auf 14 Schritte umgestellt (Header-Erkennung direkt nach Taktstrichen & Ausmaskierung vor Noten/Pausen): (1) Notenschlüssel (Schritt 4), Tonart (Schritt 5) und Taktangabe (Schritt 6) folgen jetzt direkt auf die Taktstriche (Schritt 3). (2) Bestätigte Schlüssel, Vorzeichenbereiche und Taktangaben werden vor der Erkennung von Notenköpfen (Schritt 7), Notenwert/Hälsen (Schritt 8) und Pausen (Schritt 10) aus dem Binärbild ausmaskiert, damit Schlüssel, Tonart-Vorzeichen und Taktziffern nicht mehr fälschlich als Noten oder Pausen erkannt werden. (3) Schritt 12 („Vorzeichen“) prüft nach den Bögen gezielt nur noch lokale Einzelnoten-Vorzeichen (♯/♭/♮), ohne bestätigte System-Tonarten zu überschreiben; Kontrolle (Schritt 13) und Partitur (Schritt 14) rücken entsprechend nach.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-41',
      timestamp: '2026-12-19 04:45',
      version: '3.0.4',
      summary:
        'Löschkonzept & Reihenfolge Schritt 6/7 überarbeitet: (1) Das Werkzeug „Entfernen“ (`Trash2`) wurde aus den rechten Schritt-Menüs zentral in die Toolbar des Überlagerungs-Editors verschoben (inkl. Zähler bei Mehrfachauswahl; „Alle entfernen“ verbleibt im Header als separater Schritt-Reset). (2) Neues Klick-Löschwerkzeug (`Eraser`) in der Toolbar ergänzt: Anklicken eines Elements löscht es direkt (mit Undo-Unterstützung; in Schritt 5 werden Balken gelöst bzw. Notenhälse entfernt, in Schritt 6 wird die Punktierung entfernt). (3) Schritte 6 & 7 getauscht: Schritt 6 erkennt nun zuerst Punktierungen an Notenköpfen, Schritt 7 erkennt Pausen mit verstärkter Ausmaskierung punktierter Notenköpfe (inkl. gestapelter Punkte zweistimmiger Noten) und sucht im selben Schritt direkt nach Punktierungen an den erkannten Pausen.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-40',
      timestamp: '2026-12-19 04:27',
      version: '3.0.3',
      summary:
        'Workflow-Bedienung & Schritt 12 verfeinert: (1) `Strg+A` / `Cmd+A` wählt alle Elemente des aktiven Schritts aus (in Schritt 12 stimmengefiltert). (2) Schritt-Sperren samt Sperr-Bannern und Schloss-Icons vollständig entfernt; alle Änderungen werden direkt gespeichert und abgeschlossene Schritte erhalten im Breadcrumb einen grünen Haken (`Check`). (3) Schritt 2 verfügt nun ebenfalls über `← Vorherige` / `Nächste →`-Buttons zum Durchschalten der Notenzeilen. (4) Das Verschieben-Werkzeug nutzt nun ein Mauscursor-Icon (`MousePointer2`). (5) Schritt 12 („Kontrolle“) erlaubt nun ebenfalls das direkte Verschieben sowie das Hinzufügen von Noten und Pausen inkl. `+`-Werkzeugpanel (Note/Pause, Wert, Punktierung & Stimme).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-39',
      timestamp: '2026-12-19 03:55',
      version: '3.0.2',
      summary:
        'Schritt 3 erweitert: Neue Option „Taktstriche der Akkolade koppeln“ (Standard: aktiv) mit SSOT-Helper `findAlignedAccoladeBarlines`. Vertikal ausgerichtete Taktstriche innerhalb derselben Akkolade (maximal ein nächster Treffer je Geschwister-Zeile, zeilenhöhen-skalierte Toleranz) werden beim Ziehen synchron verschoben und mit gestrichelter blauer Hilfslinie hervorgehoben; `Alt`-Ziehen löst temporär einzelne Taktstriche. Zusätzlich erlaubt ein Button „Alle N ausgerichteten Taktstriche wählen“ die schnelle Sammel-Bearbeitung (Typ/Löschen) der gesamten Taktstrich-Spalte.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-38',
      timestamp: '2026-12-19 03:36',
      version: '3.0.1',
      summary:
        'Schritt 2 verfeinert: (1) Das Feld `Abkürzung (MusicXML)` nutzt nun ebenfalls die durchsuchbare, gruppierte `InstrumentCombobox` (neuer Modus `abbreviation` mit deduplizierten Standard-Abkürzungen aus `src/data/instruments.ts`, zugeordneten Instrumentennamen, Tastaturnavigation und freier Texteingabe). (2) Mehrfachauswahl für Instrument-Daten und Gruppierung überarbeitet: Bei mehreren ausgewählten Zeilen werden abweichende Werte ehrlich als `Mehrere Werte…` angezeigt, Änderungen gelten für alle ausgewählten Zeilen, und Katalog-Defaults (Abkürzung, Transposition, GM-Programm) werden je Zeile nur bei passender Katalogauswahl aktualisiert, ohne individuelle Abkürzungen oder bei freiem Text bestehende Transpositionen zu überschreiben.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-37',
      timestamp: '2026-12-19 03:22',
      version: '3.0.0',
      summary:
        'Neuer Branch feature/orchestral-score-stage3 (Major-Version v3.0.0) gestartet — Stufe 3 vollständig umgesetzt: Transponierende Instrumente (`<transpose>` inkl. Presets wie in B, in A, in F, in Es, ±8va/15ma) und General-MIDI-Instrumentenzuordnung (`<score-instrument>`, `<midi-instrument>` mit Kanal 10 für Schlagwerk) durchgängig in Katalog, Schritt 2, OCR, MusicXML-4.0-Export und Seiten-Zusammenführung. Partitur-Vorschau (`SheetMusicSvg`) zeigt ab Zeile 2 automatisch die Instrumenten-Abkürzung und in Zeile 1 die Transpositionsangabe; der polyphone `ScoreAudioPlayer` spielt transponierende Instrumente in Konzertstimmung mit GM-Klangfamilien-Timbre ab und unterstützt Mute/Solo-Schalter pro Spur in Schritt 13. Zudem Vite-Config-Warnung (`__dirname` → `import.meta.dirname`) in `vite.config.ts` behoben.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-36',
      timestamp: '2026-12-19 03:00',
      version: '2.4.0',
      summary:
        'Instrumenten-Abkürzungen & Name/Alias-first Part-Matching umgesetzt: Der Instrumentenkatalog führt nun Standard-Abkürzungen und kanonische Synonyme (z. B. `Piano`/`Pno.`/`Klavier`/`Klav.`, `Flöte`/`Fl.`, `Viola`/`Bratsche`, `Cello`/`Violoncello`). Die Part-Zuordnung über Akkoladen (`guidedScoreBuilder.ts`) und mehrseitige PDF-Zusammenführungen (`musicXmlBuilder.ts`) gleicht Spuren jetzt primär über kanonische Namen/Aliase/Abkürzungen ab und nutzt die Position erst als Fallback (inkl. sauberer Tacet-Auffüllung mit Ganzpausen und Anlage neu hinzukommender Instrumente). Schritt 2 und die Offline-OCR pflegen ein separates Feld `Abkürzung (MusicXML)`, das im MusicXML-4.0-Export als `<part-abbreviation>` ausgegeben wird.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-35',
      timestamp: '2026-12-19 02:28',
      version: '2.3.0',
      summary:
        'Stufe 3 (Punkt 1) umgesetzt: Offline-Instrumentennamen-OCR mit lokal eingebundener deutscher Tesseract-Trainingsdatei (`@tesseract.js-data/deu`, ohne Cloud/CDN) erkennt Instrumentenbezeichnungen links neben Klammern und Grand-Staff-Systemen automatisch in Schritt 2 (inkl. Fuzzy-Abgleich gegen den Instrumentenkatalog sowie manuellem Button „OCR erkennen“ über `/api/omr/guided/detect-instruments`). Die Instrumenteneingabe wurde durch eine durchsuchbare, gruppierte Combobox (`InstrumentCombobox`) mit gängigen Instrumentenbezeichnungen und freier Texteingabe ersetzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-34',
      timestamp: '2026-12-19 00:50',
      version: '2.2.0',
      summary:
        'Schritte 6 & 7 getauscht (Schritt 6: Pausen, Schritt 7: Punktierungen für Noten & Pausen), damit Pausen vor der Punktierung erkannt und ebenfalls punktiert werden können. In Schritt 12 („Kontrolle“) lassen sich Pausen sowie kombinierte Noten+Pausen-Auswahlen nun ebenfalls punktieren (0·, 1·, 2·). In Schritt 9 („Notenschlüssel“) und Schritt 10 („Vorzeichen“) sind Notenschlüssel bzw. Vorzeichenbereiche per Klick, Strg/Shift und Shift-Rahmen auswählbar; bei aktiver Auswahl werden im Seitenmenü gezielt nur die ausgewählten Zeilen/Instrumente zur Einstellung angezeigt (inkl. „Alle Zeilen anzeigen“).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-33',
      timestamp: '2026-12-18 15:32',
      version: '2.1.0',
      summary:
        'Stufe 2 der Akkoladen- & Mehrspur-Integration abgeschlossen: Kombinierte `[`- und `{`-Klammern derselben Akkolade werden über eine erweiterte Systemlinien-Analyse zusammen erkannt, normalisiert (`A1·S1..SN` ohne doppelte Spur-Nummern) und über einen gemeinsamen linken Akkoladen-Spine gekoppelt. Gleichzeitig liegende Notensysteme einer Akkolade werden nun als parallele Spuren mit gemeinsamer Taktnummerierung verarbeitet (Takt-Matrix je Takt in Schritt 12), mehrspurig inkl. Klammern/Instrumentennamen in Schritt 13 gerendert, polyphon im AudioPlayer abgespielt, über mehrseitige PDFs zusammengeführt und als valides mehrteiliges MusicXML 4.0 (`<part-list>`, `<part-group type="start/stop">`, `<staves>2</staves>` mit Stimm-/Staff-Trennung und `<backup>`) exportiert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-32',
      timestamp: '2026-12-18 15:18',
      version: '2.0.4',
      summary:
        'Akkorde mit Sekunden-Intervall & überlappende Notenhälse korrigiert: GuidedNotehead unterstützt nun explizite Hals-Anheftungsseiten (upStemSide: left/right, downStemSide: left/right), sodass versetzte Notenköpfe (Sekunden) direkt denselben überlappenden Notenhals teilen können — sowohl per automatischer CV-Erkennung in Schritt 5, per horizontalem Ziehen am Hals-Griff und im Schritt-5-/Schritt-12-Menü („Halsseite am Notenkopf: Standard / Links / Rechts“). Zudem gruppiert die Takt-Timeline (buildVoiceTimeline & Auto-Verbalkung) sowohl Noten mit gemeinsamem Hals-X als auch horizontal anliegende Sekunden-Intervalle zuverlässig als einen gleichzeitigen Akkord statt als nachfolgende Note.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-31',
      timestamp: '2026-12-18 15:12',
      version: '2.0.3',
      summary:
        'Unterschiedliche Vorzeichen / Tonarten je Instrument bzw. Notenzeile in Schritt 10 („Vorzeichen“) umgesetzt: GuidedKeySignatureBox speichert je System ein eigenes `fifths`, die CV-Erkennung ermittelt Vorzeichen je Zeile unabhängig, im Überlagerungs-Editor erhält jedes Vorzeichen-Feld ein eigenes Tonart-Badge (z. B. `2♯`, `3♯`, `1♭`), und das Schritt-10-Menü bietet sowohl eine Sammelauswahl („Für alle Zeilen übernehmen“) als auch einzelne Dropdowns pro Instrument/Zeile inkl. korrekter Tonhöhenberechnung pro System.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-30',
      timestamp: '2026-12-18 14:58',
      version: '2.0.2',
      summary:
        'Akkoladen- & Klavierklammer-Handling in Schritt 2 präzisiert: Die Notenzeilen-Erkennung verankert den linken Systembeginn (`leftX`) nun über eine durchgehende 5-Linien-Prüfung direkt am echten Noten-/Taktbeginn statt auf vorgelagerten `[`- oder `{`-Klammern. Zudem besitzen eckige Akkoladen- und geschweifte Klavierklammern eigene runde Verschiebepunkte (analog zu den Zeilengriffen), über die alle zugehörigen Zeilen gemeinsam ausgewählt und ihr linker Beginn synchron verschoben werden können.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-29',
      timestamp: '2026-12-18 14:49',
      version: '2.0.1',
      summary:
        'Shift-Rahmenauswahl (Marquee-Select) im Überlagerungs-Editor ergänzt: Bei gehaltener Shift-Taste lässt sich in allen bearbeitbaren Schritten (2–8, 10 und 12 inkl. Stimmenfilter) per Ziehen ein Auswahlrahmen aufziehen (auch über bestehenden Elementen), mit Live-Trefferzähler und Fadenkreuz-Cursor. Strg/Cmd+Shift ergänzt bestehende Auswahlen additiv; einfacher Shift+Klick behält die Bereichsauswahl bei.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-28',
      timestamp: '2026-12-18 14:27',
      version: '2.0.0',
      summary:
        'Neuer Branch feature/accolades-multistaff (Major-Version v2.0.0) gestartet — Stufe 1 für Akkoladen & mehrspurige Notensysteme umgesetzt: GuidedStaffSystem erweitert (accoladeIndex, trackIndex, partName, staffGroupType, grandStaffGroupId), automatische Offline-CV-Erkennung verbindender linker Systemlinien und geschweifter Klammern `{` in Schritt 2, visuelle `[`/`{`-Klammern und `A·S`-Labels inkl. Instrumentennamen im Überlagerungs-Editor sowie manuelle Gruppierung (Einzeln / Akkolade / Klavier-Grand-Staff), Mehrfachauswahl-Buttons und klickbare Akkoladen-Übersicht im Schritt-2-Menü.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-27',
      timestamp: '2026-12-18 14:18',
      version: '1.4.20-guided-offline',
      summary:
        'Bereits abgeschlossene PDF-Seiten werden in der Seitenvorschau (Schritt 1 und Schritt 13 „Nächste Seite auswählen“) nun mit einem großen, transparenten grünen Häkchen überlagert; die Anzeige der zusammengeführten Seiten zählt ausschließlich abgeschlossene Seiten. Zudem wurden die Zahlenfelder für das Seiten-Sprungfeld (Breadcrumb) und BPM ohne störende Spinner-Pfeile sauber zentriert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-26',
      timestamp: '2026-12-18 14:08',
      version: '1.4.19-guided-offline',
      summary:
        'Bestätigte Partitur in eigenen Schritt 13 („Partitur“) verschoben: Partitur-Vorschau ersetzt den Überlagerungs-Editor, das Menü „Bestätigte Partitur“ dient als Schritt-13-Seitenpanel (inkl. nahtlosem Fullscreen-Übergang aus Schritt 12 mit ein-/ausklappbarem Seitenpanel rechts). Im Fullscreen-Modus erscheint die Schritt-Breadcrumb-Leiste oben über die gesamte Seitenbreite (inkl. Seiten-Sprungfeld). Mehrseitige PDF-Unterstützung ergänzt: Bedienfeld „Nächste Seite auswählen“ (Seitenauswahl & Vorschau wie in Schritt 1) in Schritt 13 startet nach Bestätigung Schritt 2 für die neue Seite, führt Partituren aller Seiten mit fortlaufender Taktnummerierung zusammen (inkl. gültigem MusicXML) und blendet links neben dem Breadcrumb ein Eingabefeld zum Springen zwischen bearbeiteten Seiten (z. B. 2/2) ein.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-25',
      timestamp: '2026-12-18 13:39',
      version: '1.4.18-guided-offline',
      summary:
        'Punktierungserkennung (Schritt 6) komplett auf isolierte runde Blob-Erkennung (Connected Components) umgebaut: Hilfslinien, Hälse, Balken, Taktstriche und Notenköpfe werden vorab ausmaskiert, Zwischenraum-Regel und Kollinearitätsprüfung filtern Linien-Stummel zuverlässig heraus, die fehlerhafte Oben/Unten-Sperre entfällt (gestapelte zweistimmige Punkte werden beide erkannt), Doppelpunktierungen werden unterstützt. „Notenwert“ (1/1–1/64) und „Stimme“ (4 Toggle-Buttons 1–4) wurden in allen Schritten (5, 7, 8, 12 inkl. 4-Stimmen-Filter) mit Schritt 5 vereinheitlicht. Alle „+“-Eingabe-Einstellungen (inkl. neuer Voreinstellungen für Taktstriche und Pausen sowie Verbleib im „+“-Modus bei Notenzeilen) bleiben nach dem Hinzufügen unverändert aktiv.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-24',
      timestamp: '2026-12-18 13:17',
      version: '1.4.17-guided-offline',
      summary:
        'Notenwert (1/1–1/64 inkl. Auto-Verbalkung & Balken-Buttons) und Stimme (4 Toggle-Buttons 1–4 ohne separaten Menüpunkt „Halsrichtung“) in Schritt 12 exakt wie in Schritt 5 vereinheitlicht. Bogen-Eingabe in Schritt 8 vereinfacht: Ein Klick auf eine Note fügt sofort einen Bogen zur nächsten Note ein (inkl. Hover-Vorschau); mit gehaltener Maustaste lassen sich Bindebögen per Ziehen über mehrere Noten erstellen.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-23',
      timestamp: '2026-12-18 12:58',
      version: '1.4.16-guided-offline',
      summary:
        'Unterscheidung zwischen gefüllten und hohlen Notenköpfen aus Schritt 4 entfernt (einheitliche Anzeige/Ausgabe ohne Kopf-Füllung). Schritt 5 in „Notenwert“ umbenannt: CV-Füllungsprüfung in Schritt 5 verlagert, Bedienfeld „Fähnchen“ durch „Notenwert“ (1/1 bis 1/64) ersetzt, Menüpunkt „Halsrichtung“ entfernt (wird automatisch über die Stimme gesteuert) und „Stimm-Zuordnung“ zu „Stimme“ mit 4 mehrfach aktivierbaren Toggle-Buttons (1 ↑, 2 ↓, 3 ↑, 4 ↓) inkl. 4-Stimmen-MusicXML-Export erweitert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-22',
      timestamp: '2026-12-18 12:46',
      version: '1.4.15-guided-offline',
      summary:
        'Schritt 12 um freie Notenlängen-Auswahl „Notenlänge“ (1/1 bis 1/64) anstelle von „Fähnchen / Wert“ erweitert (inkl. Unterstützung für 1/32- und 1/64-Noten in Typen, MusicXML mit DIVISIONS=64, bis zu 4 Fähnchen/Balken im Editor/SVG und automatischer Balken-Auflösung bei Teilauswahl); im Fullscreen-Modus des Überlagerungs-Editors wird das aktuelle Schritt-Menü als ein-/ausklappbares Seitenpanel rechts angezeigt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-21',
      timestamp: '2026-12-18 12:30',
      version: '1.4.14-guided-offline',
      summary:
        'Fähnchen-Darstellung in Editor und SVG-Vorschau um ~70 % verlängert; Bögen-Erkennung über/unter Notenbalken (entlang schräger Balken-Masken mit äußeren Hals-/Balken-Ankern) und stimmkorrekte Platzierung bei zweistimmigen Stücken (Stimme 1 oben, Stimme 2 unten) in Schritt 8 und SVG-Export korrigiert; manuelle Balken-Erstellung („+ Balken (Start → Ende)“) sowie automatische Notationsregel-Umwandlung zusammenhängender Fähnchen pro Takt/Schlag in Balken ergänzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-20',
      timestamp: '2026-12-18 11:39',
      version: '1.4.13-guided-offline',
      summary:
        'Notenhals-Erkennung bei Zweistimmigkeit korrigiert: Leerraum-Übersprung in der Hals-Suche behoben (Hals muss direkt am Notenkopf beginnen) und Spalten-Zuordnung für übereinanderstehende Noten ergänzt, sodass obere Noten den Aufwärts-Hals (↑) und untere Noten den Abwärts-Hals (↓) erhalten statt fälschlicher Doppelhälse.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-19',
      timestamp: '2026-12-18 11:36',
      version: '1.4.12-guided-offline',
      summary:
        'Notenbalken-Erkennung gegen Verwechslung mit Halte-/Bindebögen verbessert: Erhöhte Balken-Mindestdicke, lineare Geradheits- und Krümmungsprüfung (Stichhöhe & Halbspannen-Steigungsvergleich) sowie Prüfung auf echte Hals-Terminierung am Balken.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-18',
      timestamp: '2026-12-18 11:10',
      version: '1.4.11-guided-offline',
      summary:
        'Taktstrich-Erkennung gegen Verwechslung mit Notenhälsen gehärtet (Variante 2): Prüfung auf durchgängige Abdeckung aller 4 Zwischenräume inkl. oberer/unterer Randanker auf dem notenlinienfreien Bild sowie Ausschluss von Kandidaten mit direkt anliegendem Notenkopf oder angehängtem Notenbalken.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-17',
      timestamp: '2026-12-17 15:15',
      version: '1.4.10-guided-offline',
      summary:
        'Balken-Notenhals-Konsistenz abgesichert: Parallele 1/16-Balken-Treffer werden zu einem Balken zusammengeführt, verbalkte Notenseiten verbergen den Einzel-Hals-Griff sowie doppelte Fähnchen-/1/4-Eingaben in derselben Richtung (inkl. angepasster „+“-Mouseover-Vorschau, direktem „Balken auswählen“/„Aus Balken lösen“ und exakter Hals-X-Ausrichtung beim Ziehen).',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-16',
      timestamp: '2026-12-16 23:15',
      version: '1.4.9-guided-offline',
      summary:
        'Automatischer Sprung zum jeweils nächsten Element nach dem Entfernen (Notenzeilen, Taktstriche, Notenköpfe, Notenbalken, Pausen und Bögen) inklusive automatischer Bildausschnitt-Zentrierung ergänzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-15',
      timestamp: '2026-12-16 13:45',
      version: '1.4.8-guided-offline',
      summary:
        'Notenbalken-Erkennung, gemeinsame Halsausrichtung und Notenlängen-Übertragung in Schritt 5 umgesetzt (inkl. interaktivem Balken-Editor ohne doppelte Fähnchen); neuen Workflow-Schritt 8 „Bögen“ nach den Pausen ergänzt (Erkennung & Bezier-Bearbeitung von Halte- und Bindebögen inkl. MusicXML <tie>/<slur>, SVG-Bögen und Web-Audio-Bindung; Workflow erweitert auf Schritte 1–12); neue Navigationsseite „Git Graph“ direkt unter „PRD-Dokument“ mit Zoom-Steuerung und horizontaler/vertikaler Scrollbar integriert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-14',
      timestamp: '2026-12-16 13:30',
      version: '1.4.7-guided-offline',
      summary:
        'Zweistimmigkeit in einer Spur (Stimme 1, Stimme 2, Unisono „Beide (1+2)“, Doppelhälse „Beide ↑↓“ in Schritt 5, zweistimmiges MusicXML mit <backup>) und neuen Workflow-Schritt 11 „Kontrolle“ umgesetzt; Überlagerungs-Editor um Fullscreen-Icon, Stempel-Eingabe („+“) inkl. violetter Mouseover-Vorschau für Notenhälse/Punktierungen/Vorzeichen, Vorherige/Nächste für Taktstriche, automatisches Zentrieren bei Navigation und aktualisiertes 5-Farben-Schema (Vorherig Blau, Aktuell Grün, Eingabe Violett, Ausgewählt Rot, Folgeschritte Gelb) erweitert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-13',
      timestamp: '2026-12-16 13:05',
      version: '1.4.6-guided-offline',
      summary:
        '„Alle entfernen“-Button in allen 10 Schritten (inkl. Undo/Redo) ergänzt; Notenbezeichnungen direkt am Notenblatt entfernt; Balken-Erkennung und -Maskierung vor der Notenkopfsuche gegen Fehltreffer in Notenbalken implementiert; geschwungene Bezier-Fähnchen in Editor und Vorschau ergänzt; 5-Farben-Konvention (Vorherig Blau, Aktuell Violett, Eingabe & Mouseover-Vorschau Grün, Auswahl Rot, bearbeitete Folgeschritte kontraststarkes Gelb) umgesetzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-12',
      timestamp: '2026-12-16 12:45',
      version: '1.4.5-guided-offline',
      summary:
        'Neuen Workflow-Schritt 7 „Pausen“ (zwischen Punktierungen und Notenschlüssel) inkl. Offline-CV-Erkennung, Balken-Maskierung, Verschieben/Ergänzen/Entfernen und MusicXML-Taktintegration ergänzt; ausgefüllte Notenköpfe klar ausgefüllt dargestellt; Auftakt-Erkennung (implicit="yes") ohne Pausen-Auffüllung sowie Schutz vor leeren Header-Takten vor Eröffnungsstrichen umgesetzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-11',
      timestamp: '2026-12-16 12:08',
      version: '1.4.4-guided-offline',
      summary:
        'Farbkonvention (Vorherige Schritte Blau, aktueller Schritt Grün, Auswahl Rot) umgesetzt; gespeicherte spätere Schritte bleiben beim Breadcrumb-Rücksprung erhalten; Undo/Redo sowie [Vierfachpfeil / + / Bildausschnitt] als einzeilige Icon-Buttons in die Überlagerungs-Toolbar verschoben; Taktstrich-Klickbereich zoom-kompensiert vergrößert; Mehrfachauswahl mit Shift und Strg/Cmd ergänzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-10',
      timestamp: '2026-12-16 08:48',
      version: '1.4.3-guided-offline',
      summary:
        'Upload-Dialog als Schritt 1 direkt in den Breadcrumb vor „2. Notenlinien“ integriert; Workflow umfasst nun Schritte 1 (Upload) bis 9 (Taktangabe) inklusive Sperrung und Breadcrumb-Rücksprung.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-9',
      timestamp: '2026-12-16 08:44',
      version: '1.4.2-guided-offline',
      summary:
        'Notenkopf-Handling verbessert: Vollflächige, zoom-kompensierte Greifzone (Hitbox) und sprunghaftfreien Versatz-Erhalt beim Verschieben von Notenköpfen ergänzt.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-8',
      timestamp: '2026-12-16 08:36',
      version: '1.4.1-guided-offline',
      summary:
        'Überlagerungs-Editor erweitert: Seiten-Zoom repariert inkl. Toggle-Icons (Ganze Seite, Seitenbreite, Seitenhöhe), Werkzeug „Bildausschnitt“ zum Verschieben der Ansicht ergänzt sowie Rückgängig-/Wiederholen-Funktion (Buttons & Shortcuts) im geführten Workflow implementiert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-7',
      timestamp: '2026-12-15 09:42',
      version: '1.4.0-guided-offline',
      summary:
        'Branch feature/guided-offline-omr erstellt: 8-stufiger geführter Offline-OMR-Workflow mit interaktiver Überlagerung (Notenlinien, Taktstriche/Wiederholungen, Notenköpfe/Füllung, Hälse, Punktierungen, Schlüssel, Vorzeichen, Taktangabe), automatischer Schritt-Sperrung bei Bestätigung und Breadcrumb-Rücksprung.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-6',
      timestamp: '2026-12-15 09:05',
      version: '1.3.4-offline',
      summary:
        'Classical CV v2 deutlich verbessert: Sauvola-Schwellwert gegen Schatten, automatische Schräglagen-Korrektur (±4°), verbesserte Header-/Taktstrich-Trennung, beidseitige Balken-/Fähnchen-Erkennung, rhythmische Auto-Quantisierung und mehrseitige PDF-Auswahl.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-5',
      timestamp: '2026-12-15 08:50',
      version: '1.3.0-offline',
      summary:
        'Branch feature/offline-classical-omr erstellt: Gemini/KI vollständig entfernt, klassische lokale Computer-Vision-OMR-Engine (Otsu + Projektion + Notenkopf-Analyse) und lokale PDF-Rasterung implementiert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-4',
      timestamp: '2026-12-15 08:44',
      version: '1.2.1',
      summary:
        'Lokales Git-Repository (Branch main) initialisiert, REQ-009 ergänzt und aktuellen Projektstand als Basis-Commit gesichert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-3',
      timestamp: '2026-12-15 08:30',
      version: '1.2.0',
      summary:
        'Live-OMR-Scanner (Bild & PDF -> MusicXML 4.0), SVG-Notenrenderer, Web-Audio-Player, MuseScore-4-QML-Generator sowie synchronisiertes Anforderungsprojekt & PRD eingerichtet.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-2',
      timestamp: '2026-12-15 08:15',
      version: '1.1.0',
      summary:
        'MuseScore-Repository-Analyse (github.com/musescore/musescore) für Plugin-API (readScore) und MusicXML-Importer integriert.',
      author: 'ScoreBridge Studio',
    },
    {
      id: 'chg-1',
      timestamp: '2026-12-15 08:00',
      version: '1.0.0',
      summary: 'Initiales Anforderungsprojekt und Product Requirement Document (PRD) erstellt.',
      author: 'ScoreBridge Studio',
    },
  ],
  desktopConfig: {
    targetMuseScore: '4.4+',
    dpiTarget: 300,
    uiLanguage: 'en',
  },
};

export function generatePrdMarkdown(state: ProjectState): string {
  const statusCounts = {
    Verifiziert: state.requirements.filter((r) => r.status === 'Verifiziert').length,
    Implementiert: state.requirements.filter((r) => r.status === 'Implementiert').length,
    'In Arbeit': state.requirements.filter((r) => r.status === 'In Arbeit').length,
    Offen: state.requirements.filter((r) => r.status === 'Offen').length,
  };

  const reqRows = state.requirements
    .map(
      (r) =>
        `| ${r.code} | ${r.title} | ${r.category} | ${r.priority} | ${r.status} | ${r.museScoreRef || '—'} |`
    )
    .join('\n');

  const reqDetails = state.requirements
    .map(
      (r) => `### ${r.code}: ${r.title}
- **Kategorie:** ${r.category} · **Priorität:** ${r.priority} · **Status:** ${r.status} · **Aktualisiert:** ${r.updatedAt}
- **Beschreibung:** ${r.description}
- **Akzeptanzkriterien:** ${r.acceptanceCriteria}
- **Codebase-Referenz:** \`${r.museScoreRef || 'N/A'}\``
    )
    .join('\n\n');

  const milestonesText = state.milestones
    .map((m) => `- **[${m.status}]** ${m.title} (${m.target})`)
    .join('\n');

  const nfrText = state.nonFunctionalReqs.map((n, idx) => `${idx + 1}. ${n}`).join('\n');

  const changelogText = state.changelog
    .map((c) => `- **v${c.version}** (${c.timestamp}) — ${c.summary} *(${c.author})*`)
    .join('\n');

  return `# Product Requirement Document (PRD): ${state.productName}

**Version:** ${state.prdVersion}  
**Letzte Aktualisierung:** ${state.lastUpdated}  
**Referenz-Repository:** ${state.musescoreRepoUrl}  
**Anforderungsstatus:** ${statusCounts.Verifiziert} Verifiziert · ${statusCounts.Implementiert} Implementiert · ${statusCounts['In Arbeit']} In Arbeit · ${statusCounts.Offen} Offen

---

## 1. Produktvision & Zielsetzung
${state.vision}

## 2. Systemarchitektur & Desktop-Betrieb
${state.architectureSummary}

### Aktive Desktop-Konfiguration
- **Betriebsmodell:** Lokale Standalone-Desktop-App (\`scorebridge-desktop.mjs\` auf \`127.0.0.1\`, rahmenloses App-Fenster)
- **MuseScore-Ziel:** MusicXML 4.0 Export & direkter Start für MuseScore ${state.desktopConfig.targetMuseScore}
- **Ziel-Auflösung:** ${state.desktopConfig.dpiTarget} DPI
- **Oberflächensprache (Standard):** ${state.desktopConfig.uiLanguage === 'de' ? 'Deutsch' : 'English'}

### Relevante Pfade im MuseScore-Referenz-Repository
- \`src/importexport/musicxml/\` — Zweistufiger MusicXML-Importer (\`importmxmlpass1.cpp\`, \`importmxmlpass2.cpp\`)
- \`src/engraving/\` — Interne Partitur-DOM-Repräsentation (\`Score\`, \`Measure\`, \`Chord\`, \`Note\`)

## 3. Funktionale Anforderungen (Übersicht)

| ID | Anforderung | Kategorie | Priorität | Status | Codebase-Referenz |
| :--- | :--- | :--- | :--- | :--- | :--- |
${reqRows}

## 4. Detaillierte Anforderungsspezifikation

${reqDetails}

## 5. Nicht-funktionale Anforderungen
${nfrText}

## 6. Meilensteine & Projektfortschritt
${milestonesText}

## 7. Änderungsprotokoll (Changelog)
${changelogText}
`;
}
