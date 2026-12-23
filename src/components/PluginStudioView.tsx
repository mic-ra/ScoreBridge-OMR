import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import type { PluginConfig } from '../types/omr.ts';
import {
  generateBridgeServerScript,
  generateMuseScoreQml,
  generatePluginInstallGuide,
  sanitizeDpiTarget,
} from '../utils/pluginTemplates.ts';

interface PluginStudioViewProps {
  config: PluginConfig;
  musescoreRepoUrl: string;
  onUpdateConfig: (next: PluginConfig) => void;
}

type CodeTab = 'qml' | 'bridge' | 'install' | 'repo';

function getSafeExternalUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    // Fallback auf sichere Standard-URL
  }
  return 'https://github.com/musescore/musescore';
}

export const PluginStudioView: React.FC<PluginStudioViewProps> = ({
  config,
  musescoreRepoUrl,
  onUpdateConfig,
}) => {
  const [activeTab, setActiveTab] = useState<CodeTab>('qml');
  const [copied, setCopied] = useState(false);

  const safeRepoUrl = useMemo(() => getSafeExternalUrl(musescoreRepoUrl), [musescoreRepoUrl]);
  const qmlCode = useMemo(() => generateMuseScoreQml(config), [config]);
  const bridgeCode = useMemo(() => generateBridgeServerScript(config), [config]);
  const installGuide = useMemo(() => generatePluginInstallGuide(config), [config]);

  const currentCode =
    activeTab === 'qml' ? qmlCode : activeTab === 'bridge' ? bridgeCode : installGuide;
  const currentFilename =
    activeTab === 'qml'
      ? 'ScoreBridgeOMR.qml'
      : activeTab === 'bridge'
        ? 'omr-bridge-cli.mjs'
        : 'INSTALL.md';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Architecture Header & Repo Mapping */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              MuseScore Plugin-Code & Offline-Architektur
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Konfiguriere das native QML-Plugin und das direkte Offline-CLI ohne Hintergrundserver,
              Netzwerkport oder KI-Abhängigkeiten. Jede Änderung aktualisiert automatisch
              Anforderungsprojekt und PRD.
            </p>
          </div>
          <a
            href={safeRepoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>musescore/musescore auf GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* Configurator Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pt-5">
          <div className="space-y-1.5">
            <label htmlFor="ms-version" className="block text-xs font-medium text-slate-700">
              MuseScore Ziel-Version
            </label>
            <select
              id="ms-version"
              value={config.targetMuseScore}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  targetMuseScore: e.target.value as PluginConfig['targetMuseScore'],
                })
              }
              className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
            >
              <option value="4.4+">MuseScore 4.4+ (Qt 6 QML API)</option>
              <option value="4.0-4.3">MuseScore 4.0 – 4.3</option>
              <option value="3.6">MuseScore 3.6 (Qt 5 Legacy)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="engine-mode" className="block text-xs font-medium text-slate-700">
              Lokale OMR-Engine (Offline)
            </label>
            <select
              id="engine-mode"
              value={config.engineMode}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  engineMode: e.target.value as PluginConfig['engineMode'],
                })
              }
              className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
            >
              <option value="classical-cv-offline">
                Klassische Computer Vision (Otsu + Projektion)
              </option>
              <option value="audiveris-cli">Audiveris CLI (Lokal installiert)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="import-behavior" className="block text-xs font-medium text-slate-700">
              Import-Verhalten in MuseScore
            </label>
            <select
              id="import-behavior"
              value={config.importBehavior}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  importBehavior: e.target.value as PluginConfig['importBehavior'],
                })
              }
              className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
            >
              <option value="new-score">Als neue Partitur öffnen (readScore)</option>
              <option value="current-score-append">Für Übernahme in aktuelle Partitur laden</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">Ausführungsmodus</span>
            <div className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
              Direkter CLI-Aufruf (<code className="font-mono text-slate-900">omr-bridge-cli.mjs</code>) —
              kein offener Port, nur aktueller Benutzer
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dpi-target" className="block text-xs font-medium text-slate-700">
              Ziel-Rasterung für PDF-Seiten (DPI)
            </label>
            <input
              id="dpi-target"
              type="number"
              min={72}
              max={600}
              step={50}
              value={config.dpiTarget}
              onChange={(e) =>
                onUpdateConfig({ ...config, dpiTarget: sanitizeDpiTarget(Number(e.target.value)) })
              }
              className="w-full text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="plugin-ui-lang" className="block text-xs font-medium text-slate-700">
              Plugin-Sprache (Standard: English)
            </label>
            <select
              id="plugin-ui-lang"
              value={config.uiLanguage === 'de' ? 'de' : 'en'}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  uiLanguage: e.target.value === 'de' ? 'de' : 'en',
                })
              }
              className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
            >
              <option value="en">English (Default)</option>
              <option value="de">Deutsch</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs font-medium text-slate-800">
              Auto-Quantisierung im Plugin aktivieren
            </span>
            <input
              type="checkbox"
              checked={config.autoQuantize}
              onChange={(e) => onUpdateConfig({ ...config, autoQuantize: e.target.checked })}
              className="w-4 h-4 accent-blue-700"
            />
          </label>

          <label className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs font-medium text-slate-800">
              Dynamik & Artikulation übernehmen
            </span>
            <input
              type="checkbox"
              checked={config.includeDynamics}
              onChange={(e) => onUpdateConfig({ ...config, includeDynamics: e.target.checked })}
              className="w-4 h-4 accent-blue-700"
            />
          </label>
        </div>
      </section>

      {/* Code Artifacts & Repo Reference */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'qml', label: 'ScoreBridgeOMR.qml' },
                { id: 'bridge', label: 'omr-bridge-cli.mjs' },
                { id: 'install', label: 'Installationsanleitung' },
                { id: 'repo', label: 'MuseScore Codebase-Map' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab !== 'repo' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Kopiert</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kopieren</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => downloadFile(currentFilename, currentCode)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{currentFilename} laden</span>
              </button>
            </div>
          )}
        </div>

        {activeTab === 'repo' ? (
          <div className="p-6 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Anknüpfungspunkte im MuseScore-Quellcode (github.com/musescore/musescore)
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Diese Module im offiziellen MuseScore-Repository steuern Plugin-Ausführung,
                Dateizugriff und MusicXML-Import:
              </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3.5 font-medium">Repository-Pfad</th>
                    <th className="py-2.5 px-3.5 font-medium">Zuständigkeit</th>
                    <th className="py-2.5 px-3.5 font-medium">Nutzung durch ScoreBridge OMR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5 px-3.5 font-mono text-slate-900">
                      src/plugins/internal/qmlpluginapi.cpp
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700">
                      Stellt <code className="font-mono">readScore(path, nonInteractive)</code> und
                      Plugin-Lifecycle bereit
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600">
                      Öffnet das erzeugte MusicXML sofort als natives MuseScore-Dokument
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 font-mono text-slate-900">
                      src/plugins/api/qmlplugin.h & FileIO
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700">
                      QML-Dateisystem-Bindings (<code className="font-mono">tempPath()</code>,{' '}
                      <code className="font-mono">write()</code>)
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600">
                      Schreibt temporäre <code className="font-mono">.musicxml</code>-Dateien
                      plattformunabhängig
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 font-mono text-slate-900">
                      src/importexport/musicxml/internal/musicxml/
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700">
                      Zweistufiger MusicXML-Parser (<code className="font-mono">importmxmlpass1</code>{' '}
                      & <code className="font-mono">pass2</code>)
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600">
                      Validiert Struktur, Takte, Vorzeichen und überträgt sie in die Engraving-DOM
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 font-mono text-slate-900">
                      src/engraving/dom/score.cpp
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700">
                      Zentrales Partitur-Datenmodell (Takte, Segmente, Akkorde, Noten)
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600">
                      Zielstruktur für direkte C++-Erweiterungen in Meilenstein M4
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <pre className="bg-slate-950 text-slate-100 p-5 text-xs font-mono overflow-x-auto max-h-[540px] leading-relaxed">
            {currentCode}
          </pre>
        )}
      </section>
    </div>
  );
};
