import type { PluginConfig } from '../types/omr.ts';

export function sanitizeDpiTarget(dpi: number): number {
  const num = Number(dpi);
  if (!Number.isFinite(num)) return 300;
  return Math.min(600, Math.max(72, Math.round(num)));
}

function sanitizeEngineMode(mode: PluginConfig['engineMode']): PluginConfig['engineMode'] {
  return mode === 'audiveris-cli' ? 'audiveris-cli' : 'classical-cv-offline';
}

export function generateMuseScoreQml(config: PluginConfig): string {
  const isMs4 = config.targetMuseScore !== '3.6';
  const safeEngineMode = sanitizeEngineMode(config.engineMode);
  const safeDpi = sanitizeDpiTarget(config.dpiTarget);
  const safeAutoQuantize = Boolean(config.autoQuantize);
  const safeIncludeDynamics = Boolean(config.includeDynamics);

  const importLine = isMs4
    ? 'import QtQuick 2.15\nimport QtQuick.Controls 2.15\nimport QtQuick.Layouts 1.15\nimport MuseScore 3.0\nimport FileIO 3.0'
    : 'import QtQuick 2.9\nimport QtQuick.Controls 2.2\nimport QtQuick.Layouts 1.3\nimport MuseScore 3.0\nimport FileIO 3.0';

  const defaultUiLang = config.uiLanguage === 'de' ? 'de' : 'en';
  const applyScoreAction =
    config.importBehavior === 'new-score'
      ? `            // Import score directly as a new score in MuseScore\n            readScore(res.outputXmlPath, true);`
      : `            // Open recognized MusicXML score (for appending/copying into current score)\n            var imported = readScore(res.outputXmlPath, false);\n            if (imported) {\n                setStatusKey("appended");\n            }`;

  return `${importLine}

MuseScore {
    id: pluginRoot
    title: "ScoreBridge OMR (Offline) — Sheet Music Import"
    description: "Recognizes sheet music locally offline without an open network port or background daemon. Invokes omr-bridge-cli.mjs under the current user's permissions and imports MusicXML into MuseScore."
    version: "1.0.1-offline-cli"
    pluginType: "dialog"
    categoryCode: "import-export"
    requiresScore: false

    implicitWidth: 600
    implicitHeight: 460
    width: 600
    height: 460

    property string uiLanguage: ${JSON.stringify(defaultUiLang)}
    property bool settingsOpen: false
    property string statusKey: "ready"
    property string statusArg: ""
    property bool runtimeConfigLoaded: false
    property bool updatingSelectors: false
    property var activeSheetPicker: null

    property string selectedFilePath: ""
    property string engineMode: ${JSON.stringify(safeEngineMode)}
    property string defaultClef: "auto"
    property bool autoQuantize: ${safeAutoQuantize}
    property bool includeDynamics: ${safeIncludeDynamics}
    property bool enableOcr: true
    property string lyricLang: "deu+eng"
    property int targetDpi: ${safeDpi}
    property string nodeBinary: "node"
    property string configuredTempRoot: ""
    property string pendingCleanupXmlPath: ""
    property string settingsFeedback: ""
    property string cliScriptPath: resolveLocalPath(Qt.resolvedUrl("omr-bridge-cli.mjs").toString())
    property string runtimeConfigPath: resolveLocalPath(Qt.resolvedUrl("runtime-config.json").toString())

    SystemPalette {
        id: sysPalette
        colorGroup: SystemPalette.Active
    }

    FileIO {
        id: tempHelper
        onError: function(msg) {
            // Ignored: tempPath lookup errors are handled safely by path validation
        }
    }

    FileIO {
        id: configHelper
        onError: function(msg) {
            // Optional runtime-config.json missing or unreadable -> keep defaults
        }
    }

    QProcess {
        id: omrProcess
    }

    Component.onCompleted: {
        syncSelectors();
    }

    onRun: {
        if (!runtimeConfigLoaded) {
            loadRuntimeConfig();
            runtimeConfigLoaded = true;
        }
        syncSelectors();
    }

    Timer {
        id: launchTimer
        interval: 60
        repeat: false
        running: false
        onTriggered: executeOfflineCli()
    }

    Timer {
        id: cleanupTimer
        interval: 1500
        repeat: false
        running: false
        onTriggered: {
            runImmediateCleanup(pendingCleanupXmlPath);
            pendingCleanupXmlPath = "";
            quit();
        }
    }

    function tr(enText, deText) {
        return uiLanguage === "de" ? deText : enText;
    }

    function setStatusKey(key, arg) {
        statusKey = key;
        statusArg = arg ? ("" + arg) : "";
    }

    function syncSelectors() {
        updatingSelectors = true;
        try {
            uiLangSelector.currentIndex = uiLanguage === "de" ? 1 : 0;
            lyricLangSelector.currentIndex = lyricLang === "deu" ? 1 : (lyricLang === "eng" ? 2 : 0);
            if (defaultClef === "treble") {
                clefSelector.currentIndex = 1;
            } else if (defaultClef === "bass") {
                clefSelector.currentIndex = 2;
            } else {
                clefSelector.currentIndex = 0;
            }
        } finally {
            updatingSelectors = false;
        }
    }

    function getStatusText() {
        switch (statusKey) {
            case "ready":
                return tr("Status: Ready — please select a sheet music file.", "Status: Bereit — bitte Notenblatt auswählen.");
            case "fileReady":
                return tr("Ready for local offline recognition (direct user call, no port).", "Bereit zur lokalen Offline-Erkennung (direkter Benutzer-Aufruf ohne Port).");
            case "pickerUnavailable":
                return tr("File dialog is unavailable in this MuseScore build. Please paste or type the full file path above.", "Der Dateidialog ist in dieser MuseScore-Version nicht verfügbar. Bitte füge den vollständigen Dateipfad oben direkt ein.");
            case "invalidPath":
                return tr("File path is invalid or contains unsupported special characters.", "Dateipfad ungültig oder enthält nicht unterstützte Sonderzeichen.");
            case "invalidCliPath":
                return tr("Safety stop: Invalid path to omr-bridge-cli.mjs.", "Sicherheitsstopp: Ungültiger Pfad zu omr-bridge-cli.mjs.");
            case "invalidInput":
                return tr("Safety stop: Invalid input file.", "Sicherheitsstopp: Ungültige Eingabedatei.");
            case "running":
                return tr("Recognizing sheet music locally (one-shot process running)…", "Notenblatt wird lokal erkannt (Einmal-Prozess läuft)…");
            case "timeout":
                return tr("Timeout: Recognition took longer than 120 seconds.", "Zeitüberschreitung: Erkennung dauerte länger als 120 Sekunden.");
            case "noResponse":
                return statusArg
                    ? tr("Error: No valid response from omr-bridge-cli.mjs: ", "Fehler: Keine gültige Antwort von omr-bridge-cli.mjs: ") + statusArg
                    : tr("Error: No valid response from omr-bridge-cli.mjs. Verify Node.js is installed.", "Fehler: Keine gültige Antwort von omr-bridge-cli.mjs. Prüfe, ob Node.js installiert ist.");
            case "cliError":
                return tr("Error: ", "Fehler: ") + statusArg;
            case "unsafeOutput":
                return tr("Safety stop: Unexpected path for MusicXML output.", "Sicherheitsstopp: Unerwarteter Pfad für MusicXML-Ausgabe.");
            case "imported":
                return tr("Imported locally: ", "Erfolgreich lokal importiert: ") + statusArg + tr(" — cleaning up temporary file…", " — räume temporäre Datei auf…");
            case "appended":
                return tr("Score loaded. Measures can be copied/pasted into your score.", "Partitur geladen. Takte können per Kopieren/Einfügen übernommen werden.");
            case "execError":
                return tr("Failed to run omr-bridge-cli.mjs: ", "Fehler beim Ausführen von omr-bridge-cli.mjs: ") + statusArg;
            default:
                return statusArg;
        }
    }

    function applySelectedFile(rawValue, updateField) {
        var resolved = resolveLocalPath("" + (rawValue || "")).replace(/^"|"$/g, "").trim();
        if (!resolved) {
            selectedFilePath = "";
            if (updateField) fileLabel.text = "";
            runButton.enabled = false;
            setStatusKey("ready");
            return;
        }
        if (!isSafeCliPath(resolved)) {
            selectedFilePath = "";
            runButton.enabled = false;
            setStatusKey("invalidPath");
            return;
        }
        selectedFilePath = resolved;
        if (updateField) fileLabel.text = selectedFilePath;
        runButton.enabled = true;
        setStatusKey("fileReady");
    }

    function openSheetPicker() {
        var picker = activeSheetPicker;
        if (!picker) {
            var candidates = ${isMs4
              ? '["import QtQuick 2.15; import QtQuick.Dialogs; FileDialog {}", "import QtQuick 2.15; import QtQuick.Dialogs 1.3; FileDialog {}"]'
              : '["import QtQuick 2.9; import QtQuick.Dialogs 1.2; FileDialog {}"]'};
            for (var i = 0; i < candidates.length; i++) {
                try {
                    picker = Qt.createQmlObject(candidates[i], pluginRoot, "ScoreBridgeFilePicker");
                    if (picker) break;
                } catch (err) {
                    picker = null;
                }
            }
            if (!picker) {
                setStatusKey("pickerUnavailable");
                return;
            }
            picker.accepted.connect(function() {
                var picked = (typeof picker.selectedFile !== "undefined") ? picker.selectedFile : picker.fileUrl;
                applySelectedFile(picked ? picked.toString() : "", true);
            });
            activeSheetPicker = picker;
        }
        try {
            picker.title = tr("Select sheet music (image or PDF)", "Notenblatt (Bild oder PDF) auswählen");
        } catch (errTitle) {
            // Optional title property
        }
        try {
            picker.nameFilters = [tr("Sheet Music & PDFs (*.png *.jpg *.jpeg *.pdf)", "Notenblätter & PDFs (*.png *.jpg *.jpeg *.pdf)")];
        } catch (errFilters) {
            // Optional nameFilters property
        }
        picker.open();
    }

    Rectangle {
        anchors.fill: parent
        color: sysPalette.window

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: 18
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Label {
                    text: settingsOpen
                        ? tr("Settings", "Einstellungen")
                        : tr("ScoreBridge OMR — Offline Import", "ScoreBridge OMR — Offline Import")
                    color: sysPalette.windowText
                    font.pixelSize: 18
                    font.bold: true
                    Layout.fillWidth: true
                }

                Button {
                    id: settingsToggleButton
                    text: settingsOpen ? tr("Back", "Zurück") : tr("Settings", "Einstellungen")
                    onClicked: {
                        settingsFeedback = "";
                        settingsOpen = !settingsOpen;
                    }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 12
                visible: settingsOpen

                Label {
                    text: tr("Choose the display language for the MuseScore plugin. English is the default.", "Wähle die Anzeigesprache des MuseScore-Plugins. Standard ist English.")
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                    opacity: 0.85
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 12

                    Label {
                        text: tr("Language:", "Sprache:")
                        color: sysPalette.windowText
                        font.bold: true
                    }

                    ComboBox {
                        id: uiLangSelector
                        Layout.fillWidth: true
                        model: ["English", "Deutsch"]
                        onActivated: function(index) {
                            if (updatingSelectors) return;
                            var idx = (typeof index === "number") ? index : currentIndex;
                            var nextLang = idx === 1 ? "de" : "en";
                            if (nextLang !== uiLanguage) {
                                uiLanguage = nextLang;
                                syncSelectors();
                                persistUiLanguage(nextLang);
                            }
                        }
                    }
                }

                Label {
                    text: settingsFeedback
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                    opacity: 0.78
                    font.pixelSize: 11
                }

                Label {
                    text: tr("Note: Changing the plugin display language does not alter OCR recognition languages (DE + EN remain available).", "Hinweis: Die Anzeigesprache ändert nicht die OCR-Erkennungssprachen (DE + EN bleiben verfügbar).")
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                    opacity: 0.72
                    font.pixelSize: 11
                }

                Item { Layout.fillHeight: true }

                RowLayout {
                    Layout.fillWidth: true
                    Item { Layout.fillWidth: true }
                    Button {
                        text: tr("Done", "Fertig")
                        onClicked: {
                            settingsFeedback = "";
                            settingsOpen = false;
                        }
                    }
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                Layout.fillHeight: true
                spacing: 12
                visible: !settingsOpen

                Label {
                    text: tr("Select a sheet music image (PNG/JPG) or PDF file. Recognition runs once under your user account via omr-bridge-cli.mjs — no background daemon and no open network port.", "Wähle ein Notenbild (PNG/JPG) oder eine PDF-Datei aus. Die Erkennung läuft einmalig mit deinen Benutzerrechten über omr-bridge-cli.mjs — ohne Hintergrunddienst und ohne offenen Netzwerkport.")
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                    opacity: 0.85
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    TextField {
                        id: fileLabel
                        Layout.fillWidth: true
                        placeholderText: tr("No file selected yet…", "Noch keine Datei gewählt...")
                        onTextChanged: applySelectedFile(text, false)
                    }

                    Button {
                        text: tr("Browse…", "Datei wählen…")
                        onClicked: openSheetPicker()
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 12

                    Label {
                        text: tr("Clef:", "Notenschlüssel:")
                        color: sysPalette.windowText
                    }
                    ComboBox {
                        id: clefSelector
                        model: ["auto", "treble", "bass"]
                        onCurrentTextChanged: {
                            if (!updatingSelectors && currentText) {
                                defaultClef = currentText;
                            }
                        }
                    }

                    CheckBox {
                        text: tr("Auto-Quantize", "Auto-Quantisierung")
                        checked: autoQuantize
                        onCheckedChanged: autoQuantize = checked
                    }

                    CheckBox {
                        text: tr("OCR (Chords/Lyrics)", "OCR (Akkorde/Text)")
                        checked: enableOcr
                        onCheckedChanged: enableOcr = checked
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 12
                    enabled: enableOcr

                    Label {
                        text: tr("Lyrics language:", "Liedtext-Sprache:")
                        color: sysPalette.windowText
                    }
                    ComboBox {
                        id: lyricLangSelector
                        Layout.fillWidth: true
                        model: uiLanguage === "de"
                            ? ["Auto (Deutsch + Englisch)", "Deutsch", "Englisch"]
                            : ["Auto (German + English)", "German", "English"]
                        onModelChanged: syncSelectors()
                        onActivated: function(index) {
                            if (updatingSelectors) return;
                            var idx = (typeof index === "number") ? index : currentIndex;
                            lyricLang = idx === 1 ? "deu" : (idx === 2 ? "eng" : "deu+eng");
                        }
                    }
                }

                Label {
                    id: privacyNote
                    text: tr("Protection: No TCP port, no session token in process list, private output file (readable by this user only).", "Schutz: Kein TCP-Port, kein Sitzungs-Token in der Prozessliste, private Ausgabedatei (nur für diesen Benutzer lesbar).")
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                    opacity: 0.72
                    font.pixelSize: 11
                }

                Label {
                    id: statusLabel
                    text: getStatusText()
                    color: sysPalette.windowText
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }

                Item { Layout.fillHeight: true }

                RowLayout {
                    Layout.fillWidth: true
                    Item { Layout.fillWidth: true }

                    Button {
                        text: tr("Cancel", "Abbrechen")
                        onClicked: quit()
                    }

                    Button {
                        id: runButton
                        text: tr("Recognize && Import Locally", "Lokal erkennen && importieren")
                        enabled: false
                        onClicked: startOfflineOmrImport()
                    }
                }
            }
        }
    }

    function resolveLocalPath(urlStr) {
        if (!urlStr || typeof urlStr !== "string") return "";
        if (urlStr.indexOf("file://") !== 0) return urlStr;
        try {
            var decoded = decodeURIComponent(urlStr).replace(/^file:\\/\\/(?:\\/([A-Za-z]:))?/, "$1");
            if (/[\\u0000-\\u001F\\u007F]/.test(decoded)) return "";
            return decoded;
        } catch (err) {
            return "";
        }
    }

    function isSafeCliPath(filePath) {
        if (!filePath || typeof filePath !== "string") return false;
        var trimmed = filePath.trim();
        if (!trimmed || trimmed.charAt(0) === "-") return false;
        if (/["'\`;|&$<>\\u0000-\\u001F\\u007F]/.test(trimmed)) return false;
        return true;
    }

    function isSafeScriptPath(scriptPath) {
        return isSafeCliPath(scriptPath) && /(?:^|[\\\\\\/])omr-bridge-cli\\.mjs$/.test(scriptPath);
    }

    function isSafeNodeBinary(binPath) {
        if (!binPath || typeof binPath !== "string") return false;
        var trimmed = binPath.trim();
        if (trimmed === "node" || trimmed === "node.exe") return true;
        if (!isSafeCliPath(trimmed)) return false;
        if (/(?:^|[\\\\\\/])\\.\\.(?:$|[\\\\\\/])/.test(trimmed)) return false;
        var normLower = trimmed.replace(/\\\\/g, "/").toLowerCase();
        if (/\\/(downloads|temp|tmp)\\//.test(normLower)) return false;
        return /(?:^|[\\\\\\/])node(?:\\.exe)?$/i.test(trimmed);
    }

    function normalizeLyricLang(raw) {
        if (raw === "deu" || raw === "eng" || raw === "deu+eng") return raw;
        return "deu+eng";
    }

    function normalizeUiLang(raw) {
        return raw === "de" ? "de" : "en";
    }

    function normalizeDirPrefix(dirPath) {
        if (!dirPath || typeof dirPath !== "string") return "";
        return dirPath.replace(/\\\\/g, "/").replace(/\\/+$/, "").toLowerCase();
    }

    function loadRuntimeConfig() {
        if (!runtimeConfigPath || !isSafeCliPath(runtimeConfigPath)) return;
        try {
            configHelper.source = runtimeConfigPath;
            var raw = ("" + configHelper.read()).replace(/^\\uFEFF/, "");
            if (!raw || raw.length > 16384) return;
            var cfg = JSON.parse(raw);
            if (!cfg || typeof cfg !== "object") return;
            if (isSafeNodeBinary(cfg.nodePath)) {
                nodeBinary = cfg.nodePath.trim();
            }
            if (typeof cfg.tempRoot === "string" && isSafeCliPath(cfg.tempRoot)) {
                var trimmedRoot = cfg.tempRoot.trim();
                if (!/(?:^|[\\\\\\/])\\.\\.(?:$|[\\\\\\/])/.test(trimmedRoot) && !/\\/downloads\\//i.test(trimmedRoot.replace(/\\\\/g, "/"))) {
                    configuredTempRoot = trimmedRoot;
                }
            }
            if (cfg.defaultLyricLang) {
                lyricLang = normalizeLyricLang(cfg.defaultLyricLang);
            }
            if (cfg.uiLanguage) {
                uiLanguage = normalizeUiLang(cfg.uiLanguage);
            }
        } catch (err) {
            // Optional runtime-config.json missing or invalid -> keep defaults (English)
        }
    }

    function persistUiLanguage(nextLang) {
        var safeLang = normalizeUiLang(nextLang);
        if (!isSafeScriptPath(cliScriptPath)) {
            settingsFeedback = tr("Could not save setting: invalid CLI path.", "Einstellung konnte nicht gespeichert werden: ungültiger CLI-Pfad.");
            return;
        }
        var safeNode = isSafeNodeBinary(nodeBinary) ? nodeBinary : "node";
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\\"" + safeNode + "\\"" : safeNode;
        var cmd = quotedNode + " \\"" + cliScriptPath + "\\" --set-ui-lang=" + safeLang;
        try {
            omrProcess.start(cmd);
            var ok = omrProcess.waitForFinished(5000);
            if (ok) {
                var res = parseLastJsonLine("" + omrProcess.readAllStandardOutput());
                if (res && res.ok) {
                    settingsFeedback = tr("Language saved to runtime-config.json.", "Sprache in runtime-config.json gespeichert.");
                    return;
                }
            }
            settingsFeedback = tr("Language changed for this session (saving failed).", "Sprache für diese Sitzung geändert (Speichern fehlgeschlagen).");
        } catch (err) {
            settingsFeedback = tr("Language changed for this session (saving failed).", "Sprache für diese Sitzung geändert (Speichern fehlgeschlagen).");
        }
    }

    function isSafeOutputXmlPath(xmlPath) {
        if (!xmlPath || typeof xmlPath !== "string") return false;
        if (/[\\u0000-\\u001F\\u007F]/.test(xmlPath)) return false;
        if (/(?:^|[\\\\\\/])\\.\\.(?:$|[\\\\\\/])/.test(xmlPath)) return false;
        var normOut = xmlPath.replace(/\\\\/g, "/");
        var outLower = normOut.toLowerCase();
        var allowedTmp = normalizeDirPrefix("" + tempHelper.tempPath());
        var allowedCfg = normalizeDirPrefix(configuredTempRoot);
        var inTmp = allowedTmp && outLower.indexOf(allowedTmp + "/") === 0;
        var inCfg = allowedCfg && outLower.indexOf(allowedCfg + "/") === 0;
        if ((allowedTmp || allowedCfg) && !inTmp && !inCfg) {
            return false;
        }
        return /\\/scorebridge-out-[A-Za-z0-9]{6,}\\/score\\.musicxml$/.test(normOut);
    }

    function runImmediateCleanup(xmlPath) {
        if (!xmlPath || !isSafeCliPath(xmlPath) || !isSafeOutputXmlPath(xmlPath)) return;
        if (!isSafeScriptPath(cliScriptPath)) return;
        var safeNode = isSafeNodeBinary(nodeBinary) ? nodeBinary : "node";
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\\"" + safeNode + "\\"" : safeNode;
        var cleanupCmd = quotedNode + " \\"" + cliScriptPath + "\\" --cleanup=\\"" + xmlPath + "\\"";
        try {
            omrProcess.start(cleanupCmd);
            omrProcess.waitForFinished(5000);
        } catch (err) {
            // Best-effort Sofort-Cleanup; Fallback räumt nach 5 Minuten auf
        }
    }

    function sanitizeDisplayText(raw, fallback) {
        if (typeof raw !== "string") return fallback;
        var clean = raw.replace(/[\\u0000-\\u001F\\u007F]/g, " ").trim();
        if (!clean) return fallback;
        return clean.length > 120 ? clean.slice(0, 120) : clean;
    }

    function getSafeClef(value) {
        if (value === "treble" || value === "bass" || value === "alto" || value === "tenor") {
            return value;
        }
        return "auto";
    }

    function parseLastJsonLine(rawText) {
        if (typeof rawText !== "string") return null;
        var lines = rawText.split(/\\r?\\n/);
        for (var i = lines.length - 1; i >= 0; i--) {
            var line = lines[i].trim();
            if (line.charAt(0) === "{" && line.charAt(line.length - 1) === "}") {
                try {
                    return JSON.parse(line);
                } catch (err) {
                    return null;
                }
            }
        }
        return null;
    }

    function startOfflineOmrImport() {
        if (!selectedFilePath) return;
        if (!isSafeScriptPath(cliScriptPath)) {
            setStatusKey("invalidCliPath");
            return;
        }
        if (!isSafeCliPath(selectedFilePath)) {
            setStatusKey("invalidInput");
            return;
        }
        runButton.enabled = false;
        setStatusKey("running");
        launchTimer.start();
    }

    function executeOfflineCli() {
        var safeClef = getSafeClef(defaultClef);
        var safeDpi = Math.min(600, Math.max(72, Math.round(targetDpi || 300)));
        var safeNode = isSafeNodeBinary(nodeBinary) ? nodeBinary : "node";
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\\"" + safeNode + "\\"" : safeNode;
        var safeLang = normalizeLyricLang(lyricLang);
        var cmd = quotedNode + " \\"" + cliScriptPath + "\\""
            + " --input=\\"" + selectedFilePath + "\\""
            + " --clef=" + safeClef
            + " --dpi=" + safeDpi
            + " --quantize=" + (autoQuantize ? "true" : "false")
            + " --dynamics=" + (includeDynamics ? "true" : "false")
            + " --ocr=" + (enableOcr ? "true" : "false")
            + " --lyric-lang=" + safeLang;

        try {
            omrProcess.start(cmd);
            var finished = omrProcess.waitForFinished(120000);
            if (!finished) {
                try {
                    omrProcess.kill();
                } catch (errKill) {
                    // Ignore kill failure if process already exited
                }
                runButton.enabled = true;
                setStatusKey("timeout");
                return;
            }

            var rawOut = "" + omrProcess.readAllStandardOutput();
            var res = parseLastJsonLine(rawOut);
            if (!res || typeof res !== "object") {
                var rawErr = "";
                try {
                    rawErr = "" + omrProcess.readAllStandardError();
                } catch (errRead) {
                    rawErr = "";
                }
                runButton.enabled = true;
                setStatusKey("noResponse", sanitizeDisplayText(rawErr, ""));
                return;
            }

            if (!res.ok) {
                runButton.enabled = true;
                setStatusKey("cliError", sanitizeDisplayText(res.error, tr("Local recognition failed.", "Lokale Erkennung fehlgeschlagen.")));
                return;
            }

            if (!isSafeOutputXmlPath(res.outputXmlPath)) {
                runButton.enabled = true;
                setStatusKey("unsafeOutput");
                return;
            }

${applyScoreAction}
            setStatusKey("imported", sanitizeDisplayText(res.title, tr("Score", "Partitur")));
            pendingCleanupXmlPath = res.outputXmlPath;
            cleanupTimer.start();
        } catch (err) {
            runButton.enabled = true;
            setStatusKey("execError", err.message);
        }
    }
}
`;
}

export function generateBridgeServerScript(config: PluginConfig): string {
  const defaultDpi = sanitizeDpiTarget(config.dpiTarget);
  const engineMode = sanitizeEngineMode(config.engineMode);

  const sharedCliHelpers = `const MAX_INPUT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_MUSICXML_BYTES = 20 * 1024 * 1024; // 20 MB
const STALE_OUT_DIR_MS = 5 * 60 * 1000; // 5 Minuten
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.pdf']);
const ALLOWED_CLEF_HINTS = new Set(['auto', 'treble', 'bass', 'alto', 'tenor']);

function writeJsonResult(payload, exitCode) {
  process.stdout.write(JSON.stringify(payload) + '\\n');
  process.exitCode = exitCode;
}

function parseCliArgs(argv) {
  const opts = {
    input: '',
    clef: 'auto',
    dpi: DEFAULT_DPI,
    quantize: false,
    dynamics: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--input=')) {
      const val = arg.slice('--input='.length);
      if (val.length > 4096) {
        throw new Error('Dateipfad ist zu lang (max. 4096 Zeichen).');
      }
      opts.input = val;
    } else if (arg.startsWith('--clef=')) {
      const value = arg.slice('--clef='.length);
      opts.clef = ALLOWED_CLEF_HINTS.has(value) ? value : 'auto';
    } else if (arg.startsWith('--dpi=')) {
      opts.dpi = clampDpi(arg.slice('--dpi='.length), DEFAULT_DPI);
    } else if (arg.startsWith('--quantize=')) {
      opts.quantize = arg.slice('--quantize='.length) === 'true';
    } else if (arg.startsWith('--dynamics=')) {
      opts.dynamics = arg.slice('--dynamics='.length) === 'true';
    }
  }
  return opts;
}

function clampDpi(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(600, Math.max(72, Math.round(num)));
}

function makePrivateTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Auf Windows regelt die Benutzer-ACL den Zugriff
  }
  return dir;
}

function cleanupStaleOutputDirs() {
  try {
    const tmpRoot = os.tmpdir();
    const myUid = typeof process.getuid === 'function' ? process.getuid() : null;
    const now = Date.now();
    for (const entry of fs.readdirSync(tmpRoot)) {
      if (!/^scorebridge-out-[A-Za-z0-9]{6,}$/.test(entry)) continue;
      const fullPath = path.join(tmpRoot, entry);
      try {
        const stat = fs.lstatSync(fullPath);
        if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
        if (myUid !== null && stat.uid !== myUid) continue;
        if (now - stat.mtimeMs > STALE_OUT_DIR_MS) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // Fremde oder gerade aktive Ordner ignorieren
      }
    }
  } catch {
    // Best-effort Cleanup
  }
}

function validateLocalInputFile(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new Error('Keine Eingabedatei übergeben (--input=...).');
  }
  if (/[\\u0000-\\u001F\\u007F]/.test(rawPath)) {
    throw new Error('Dateipfad enthält unzulässige Steuerzeichen.');
  }
  if (rawPath.trim().startsWith('-')) {
    throw new Error('Dateipfad darf nicht mit "-" beginnen.');
  }
  const resolved = path.resolve(rawPath.trim());
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(\`Dateityp \${ext || '(ohne Endung)'} ist nicht erlaubt.\`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error('Lokale Eingabedatei nicht gefunden.');
  }
  const realPath = fs.realpathSync(resolved);
  const realExt = path.extname(realPath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(realExt)) {
    throw new Error(\`Aufgelöster Dateityp \${realExt || '(ohne Endung)'} ist nicht erlaubt.\`);
  }
  const stat = fs.statSync(realPath);
  if (!stat.isFile()) {
    throw new Error('Der angegebene Pfad ist keine reguläre Datei.');
  }
  if (stat.size <= 0 || stat.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Dateigröße liegt außerhalb des erlaubten Bereichs (max. 50 MB).');
  }
  return { realPath, ext: realExt };
}

function writePrivateMusicXml(musicXml) {
  if (
    typeof musicXml !== 'string' ||
    musicXml.length === 0 ||
    Buffer.byteLength(musicXml, 'utf-8') > MAX_MUSICXML_BYTES ||
    (!musicXml.includes('<score-partwise') && !musicXml.includes('<score-timewise'))
  ) {
    throw new Error('Erzeugte MusicXML-Ausgabe ist ungültig oder zu groß (max. 20 MB).');
  }
  if (/<!ENTITY\\b/i.test(musicXml) || /<!DOCTYPE[^>]*\\[/i.test(musicXml)) {
    throw new Error('MusicXML enthält unzulässige XML-Entity- oder DTD-Deklarationen.');
  }
  const outDir = makePrivateTempDir('scorebridge-out-');
  const outFile = path.join(outDir, 'score.musicxml');
  fs.writeFileSync(outFile, musicXml, { encoding: 'utf-8', mode: 0o600 });
  return { outDir, outFile };
}`;

  if (engineMode === 'audiveris-cli') {
    return `// Einmal-CLI für MuseScore mit Audiveris (kein Server, kein offener Port, nur aktueller Benutzer)
// Voraussetzung: Audiveris lokal installiert (https://github.com/Audiveris/audiveris)
// Wird direkt vom MuseScore-Plugin über QProcess aufgerufen und beendet sich sofort danach.
// Test: node omr-bridge-cli.mjs --input="/pfad/zum/notenblatt.pdf"
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const DEFAULT_DPI = ${defaultDpi};

${sharedCliHelpers}

async function main() {
  cleanupStaleOutputDirs();
  let tmpAudDir = '';
  let outDir = '';
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    const { realPath } = validateLocalInputFile(opts.input);

    tmpAudDir = makePrivateTempDir('scorebridge-audiveris-');
    const realAudDir = fs.realpathSync(tmpAudDir);
    await execFileAsync('audiveris', ['-batch', '-export', '-output', realAudDir, realPath], {
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
    });

    const xmlFile = fs
      .readdirSync(realAudDir)
      .find((f) => f.toLowerCase().endsWith('.musicxml') || f.toLowerCase().endsWith('.xml'));
    if (!xmlFile) {
      throw new Error('Audiveris hat keine unkomprimierte MusicXML-Ausgabe (.musicxml/.xml) erzeugt.');
    }

    const xmlPath = path.realpathSync(path.join(realAudDir, xmlFile));
    if (!xmlPath.startsWith(realAudDir + path.sep)) {
      throw new Error('Unerlaubter Ausgabepfad erkannt.');
    }
    const xmlStat = fs.statSync(xmlPath);
    if (!xmlStat.isFile() || xmlStat.size > MAX_MUSICXML_BYTES) {
      throw new Error('MusicXML-Ausgabe überschreitet das erlaubte Größenlimit (20 MB).');
    }

    const musicXml = fs.readFileSync(xmlPath, 'utf-8');
    const written = writePrivateMusicXml(musicXml);
    outDir = written.outDir;

    writeJsonResult({ ok: true, title: path.basename(realPath), outputXmlPath: written.outFile }, 0);
  } catch (err) {
    if (outDir) {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
    writeJsonResult(
      { ok: false, error: err instanceof Error ? err.message : 'Verarbeitungsfehler.' },
      1
    );
  } finally {
    if (tmpAudDir) {
      fs.rmSync(tmpAudDir, { recursive: true, force: true });
    }
  }
}

main();
`;
  }

  return `// Eigenständiges Einmal-CLI für MuseScore (Klassische Computer Vision + DE/EN-OCR)
// Diese Datei wird aus src/plugin/omrBridgeCli.ts über esbuild als eigenständige JavaScript-Datei erzeugt:
//   npm run build:plugin  ->  dist-plugin/omr-bridge-cli.mjs
//
// Funktionen der gebündelten Datei (dist-plugin/omr-bridge-cli.mjs):
// - Kein HTTP-Server, kein offener Port, kein Hintergrunddienst, kein Token in der Prozessliste
// - Vollständige geführte Offline-OMR-Pipeline inkl. Instrumenten-, Akkord- und Liedtext-OCR (DE + EN)
// - Robuste Pfad-Erkennung für Poppler (pdftoppm.exe) und tessdata (runtime-config.json / Plugin-Ordner / WinGet / PATH)
// - Unterstützte Parameter:
//     --check                                         (Selbsttest für Windows-Installer)
//     --input="<datei>"                               (.png, .jpg, .jpeg, .pdf, max. 50 MB)
//     --clef=auto|treble|bass|alto|tenor
//     --dpi=${defaultDpi}                                        (72–600)
//     --page=1                                        (PDF-Seite 1–9999)
//     --quantize=true|false
//     --dynamics=true|false
//     --ocr=true|false
//     --lyric-lang=deu+eng|deu|eng
//     --set-ui-lang=en|de                             (speichert Plugin-Anzeigesprache)
//
// Optionale runtime-config.json direkt neben omr-bridge-cli.mjs:
// {
//   "nodePath": "C:/Program Files/nodejs/node.exe",
//   "popplerPath": "C:/Pfad/zu/poppler/Library/bin/pdftoppm.exe",
//   "tessdataDir": "C:/Pfad/zu/ScoreBridgeOMR/tessdata",
//   "defaultLyricLang": "deu+eng",
//   "uiLanguage": "en"
// }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_DPI = ${defaultDpi};

${sharedCliHelpers}

function main() {
  cleanupStaleOutputDirs();
  if (process.argv.includes('--check')) {
    writeJsonResult(
      {
        ok: true,
        mode: 'template-stub',
        defaultDpi: DEFAULT_DPI,
        hint: 'Führe im Projektordner "npm run build:plugin" aus, um dist-plugin/omr-bridge-cli.mjs mit allen OMR- und OCR-Modulen zu erzeugen.',
      },
      0
    );
    return;
  }
  writeJsonResult(
    {
      ok: false,
      error:
        'Dies ist nur die Platzhalter-Vorlage. Bitte "npm run build:plugin" ausführen und dist-plugin/omr-bridge-cli.mjs verwenden.',
    },
    1
  );
}

main();
`;
}

export function generatePluginInstallGuide(config: PluginConfig): string {
  return `# Offline-Installation in MuseScore (${config.targetMuseScore})

Dieser Branch arbeitet **vollständig offline ohne Cloud-APIs, ohne KI-Modelle und ohne offenen Netzwerkport**.

1. **Eigenständiges CLI-Bundle bauen:**
   Im Projektverzeichnis ausführen:
   \`\`\`bash
   npm run build:plugin
   \`\`\`
   Das erzeugt \`dist-plugin/omr-bridge-cli.mjs\` — vollständig nach JavaScript gebündelt (kein TypeScript zur Laufzeit nötig), inklusive klassischer Offline-OMR-Pipeline sowie Instrumenten-, Akkord- und Liedtext-OCR (DE + EN).

2. **Plugin-Dateien in deinen persönlichen MuseScore-Plugin-Ordner legen:**
   - \`ScoreBridgeOMR.qml\` (\`v1.0.1-offline-cli\`)
   - \`dist-plugin/omr-bridge-cli.mjs\` (als \`omr-bridge-cli.mjs\`)
   - Optional \`runtime-config.json\` (vom Installer geschrieben, mit \`nodePath\`, \`popplerPath\`, \`tessdataDir\`, \`defaultLyricLang\`, \`uiLanguage\`: Standard \`"en"\`)
   - **Windows:** \`%USERPROFILE%\\Documents\\MuseScore4\\Plugins\\ScoreBridgeOMR\\\`
   - **macOS:** \`~/Documents/MuseScore4/Plugins/ScoreBridgeOMR/\`
   - **Linux:** \`~/Documents/MuseScore4/Plugins/ScoreBridgeOMR/\`

3. **OCR-Laufzeit & Sprachdaten (Deutsch + Englisch) einrichten:**
   Im Plugin-Ordner einmalig ausführen:
   \`\`\`bash
   npm install tesseract.js @tesseract.js-data/deu @tesseract.js-data/eng
   \`\`\`
   *(Alternativ legt der Installer \`deu.traineddata.gz\` und \`eng.traineddata.gz\` direkt in \`<Plugin-Ordner>\\tessdata\\\` ab. Poppler \`pdftoppm.exe\` wird über \`runtime-config.json\`, \`SCOREBRIDGE_POPPLER_DIR\`, \`<Plugin-Ordner>\\poppler\\\`, WinGet oder \`PATH\` gefunden.)*

4. **Installation prüfen (Selbsttest):**
   \`\`\`bash
   node omr-bridge-cli.mjs --check
   \`\`\`
   Prüft Node.js-Version, Poppler-Verfügbarkeit und lokale \`deu\`/\`eng\`-Sprachdaten ohne offene Ports.

5. **Plugin in MuseScore aktivieren & nutzen:**
   Öffne MuseScore -> \`Plugins\` -> \`Plugin-Verwaltung\` -> Aktiviere **ScoreBridge OMR (Offline)**. Starte \`Plugins -> Import/Export -> ScoreBridge OMR (Offline)\`, wähle optional **OCR (Akkorde/Text)** und die **Liedtext-Sprache** (\`Auto (Deutsch + Englisch)\` / \`Deutsch\` / \`Englisch\`).

6. **Benutzer-Isolation & Schutzmaßnahmen:**
   - **Kein Netzwerkport & kein Hintergrunddienst:** Es lauscht kein lokaler HTTP-Server; andere Benutzerkonten oder Browser-Tabs erhalten keinen Zugriff.
   - **Windows-robuste Pfade:** \`node.exe\` und \`pdftoppm.exe\` funktionieren über \`runtime-config.json\` auch ohne vorherigen Windows-Neustart nach der Installation; Temp-Pfadprüfung unterstützt Laufwerksbuchstaben und 8.3-Kurzpfade.
   - **Strenge Dateiprüfung & Limits:** Erlaubt nur \`.png\`, \`.jpg\`, \`.jpeg\` und \`.pdf\` (max. 50 MB Eingabe, max. 20 MB MusicXML-Ausgabe), blockiert \`<!ENTITY\`/DTD-Deklarationen und räumt veraltete private Temp-Ordner automatisch auf.
`;
}

