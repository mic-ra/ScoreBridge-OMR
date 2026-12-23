import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.15
import MuseScore 3.0
import FileIO 3.0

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

    property string uiLanguage: "en"
    property bool settingsOpen: false
    property string statusKey: "ready"
    property string statusArg: ""
    property bool runtimeConfigLoaded: false
    property bool updatingSelectors: false
    property var activeSheetPicker: null

    property string selectedFilePath: ""
    property string engineMode: "classical-cv-offline"
    property string defaultClef: "auto"
    property bool autoQuantize: true
    property bool includeDynamics: true
    property bool enableOcr: true
    property string lyricLang: "deu+eng"
    property int targetDpi: 300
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
            var candidates = ["import QtQuick 2.15; import QtQuick.Dialogs; FileDialog {}", "import QtQuick 2.15; import QtQuick.Dialogs 1.3; FileDialog {}"];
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
            var decoded = decodeURIComponent(urlStr).replace(/^file:\/\/(?:\/([A-Za-z]:))?/, "$1");
            if (/[\u0000-\u001F\u007F]/.test(decoded)) return "";
            return decoded;
        } catch (err) {
            return "";
        }
    }

    function isSafeCliPath(filePath) {
        if (!filePath || typeof filePath !== "string") return false;
        var trimmed = filePath.trim();
        if (!trimmed || trimmed.charAt(0) === "-") return false;
        if (/["'`;|&$<>\u0000-\u001F\u007F]/.test(trimmed)) return false;
        return true;
    }

    function isSafeScriptPath(scriptPath) {
        return isSafeCliPath(scriptPath) && /(?:^|[\\\/])omr-bridge-cli\.mjs$/.test(scriptPath);
    }

    function isSafeNodeBinary(binPath) {
        if (!binPath || typeof binPath !== "string") return false;
        var trimmed = binPath.trim();
        if (trimmed === "node" || trimmed === "node.exe") return true;
        if (!isSafeCliPath(trimmed)) return false;
        if (/(?:^|[\\\/])\.\.(?:$|[\\\/])/.test(trimmed)) return false;
        var normLower = trimmed.replace(/\\/g, "/").toLowerCase();
        if (/\/(downloads|temp|tmp)\//.test(normLower)) return false;
        return /(?:^|[\\\/])node(?:\.exe)?$/i.test(trimmed);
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
        return dirPath.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    }

    function loadRuntimeConfig() {
        if (!runtimeConfigPath || !isSafeCliPath(runtimeConfigPath)) return;
        try {
            configHelper.source = runtimeConfigPath;
            var raw = ("" + configHelper.read()).replace(/^\uFEFF/, "");
            if (!raw || raw.length > 16384) return;
            var cfg = JSON.parse(raw);
            if (!cfg || typeof cfg !== "object") return;
            if (isSafeNodeBinary(cfg.nodePath)) {
                nodeBinary = cfg.nodePath.trim();
            }
            if (typeof cfg.tempRoot === "string" && isSafeCliPath(cfg.tempRoot)) {
                var trimmedRoot = cfg.tempRoot.trim();
                if (!/(?:^|[\\\/])\.\.(?:$|[\\\/])/.test(trimmedRoot) && !/\/downloads\//i.test(trimmedRoot.replace(/\\/g, "/"))) {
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
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\"" + safeNode + "\"" : safeNode;
        var cmd = quotedNode + " \"" + cliScriptPath + "\" --set-ui-lang=" + safeLang;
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
        if (/[\u0000-\u001F\u007F]/.test(xmlPath)) return false;
        if (/(?:^|[\\\/])\.\.(?:$|[\\\/])/.test(xmlPath)) return false;
        var normOut = xmlPath.replace(/\\/g, "/");
        var outLower = normOut.toLowerCase();
        var allowedTmp = normalizeDirPrefix("" + tempHelper.tempPath());
        var allowedCfg = normalizeDirPrefix(configuredTempRoot);
        var inTmp = allowedTmp && outLower.indexOf(allowedTmp + "/") === 0;
        var inCfg = allowedCfg && outLower.indexOf(allowedCfg + "/") === 0;
        if ((allowedTmp || allowedCfg) && !inTmp && !inCfg) {
            return false;
        }
        return /\/scorebridge-out-[A-Za-z0-9]{6,}\/score\.musicxml$/.test(normOut);
    }

    function runImmediateCleanup(xmlPath) {
        if (!xmlPath || !isSafeCliPath(xmlPath) || !isSafeOutputXmlPath(xmlPath)) return;
        if (!isSafeScriptPath(cliScriptPath)) return;
        var safeNode = isSafeNodeBinary(nodeBinary) ? nodeBinary : "node";
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\"" + safeNode + "\"" : safeNode;
        var cleanupCmd = quotedNode + " \"" + cliScriptPath + "\" --cleanup=\"" + xmlPath + "\"";
        try {
            omrProcess.start(cleanupCmd);
            omrProcess.waitForFinished(5000);
        } catch (err) {
            // Best-effort Sofort-Cleanup; Fallback räumt nach 5 Minuten auf
        }
    }

    function sanitizeDisplayText(raw, fallback) {
        if (typeof raw !== "string") return fallback;
        var clean = raw.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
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
        var lines = rawText.split(/\r?\n/);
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
        var quotedNode = safeNode.indexOf(" ") !== -1 ? "\"" + safeNode + "\"" : safeNode;
        var safeLang = normalizeLyricLang(lyricLang);
        var cmd = quotedNode + " \"" + cliScriptPath + "\""
            + " --input=\"" + selectedFilePath + "\""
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

            // Import score directly as a new score in MuseScore
            readScore(res.outputXmlPath, true);
            setStatusKey("imported", sanitizeDisplayText(res.title, tr("Score", "Partitur")));
            pendingCleanupXmlPath = res.outputXmlPath;
            cleanupTimer.start();
        } catch (err) {
            runButton.enabled = true;
            setStatusKey("execError", err.message);
        }
    }
}
