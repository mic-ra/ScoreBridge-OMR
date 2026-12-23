import React, { useState } from 'react';
import { Check, Copy, Download, RefreshCw, Save } from 'lucide-react';
import type { ProjectState } from '../types/omr.ts';

interface PrdDocumentViewProps {
  project: ProjectState;
  prdMarkdown: string;
  isSaving: boolean;
  lastSavedAt: string | null;
  onChangeMarkdown: (next: string) => void;
  onRegenerateFromProject: () => void;
  onSaveToDisk: () => void;
}

export const PrdDocumentView: React.FC<PrdDocumentViewProps> = ({
  project,
  prdMarkdown,
  isSaving,
  lastSavedAt,
  onChangeMarkdown,
  onRegenerateFromProject,
  onSaveToDisk,
}) => {
  const [mode, setMode] = useState<'structured' | 'markdown'>('structured');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(prdMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([prdMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PRD.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Product Requirement Document (PRD.md)
            </h2>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              Version {project.prdVersion} · Stand {project.lastUpdated}
              {lastSavedAt ? ` · Synchronisiert um ${lastSavedAt}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('structured')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  mode === 'structured'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dokumentansicht
              </button>
              <button
                type="button"
                onClick={() => setMode('markdown')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  mode === 'markdown'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Markdown bearbeiten
              </button>
            </div>

            <button
              type="button"
              onClick={onRegenerateFromProject}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Aus Projekt synchronisieren</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
              onClick={onSaveToDisk}
              disabled={isSaving}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>{isSaving ? 'Speichert…' : 'PRD.md sichern'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>PRD.md herunterladen</span>
            </button>
          </div>
        </div>

        {mode === 'markdown' ? (
          <div className="pt-5">
            <textarea
              value={prdMarkdown}
              onChange={(e) => onChangeMarkdown(e.target.value)}
              rows={26}
              className="w-full font-mono text-xs leading-relaxed bg-slate-950 text-slate-100 rounded-lg p-5 border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        ) : (
          <div className="pt-6 space-y-8 max-w-4xl">
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                1. Produktvision & Zielsetzung
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">{project.vision}</p>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                2. Systemarchitektur & MuseScore-Anbindung
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                {project.architectureSummary}
              </p>
              <div className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500">Ziel-Version:</span>{' '}
                  <span className="font-medium text-slate-900">
                    MuseScore {project.pluginConfig.targetMuseScore}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Import-Verhalten:</span>{' '}
                  <span className="font-medium text-slate-900">
                    {project.pluginConfig.importBehavior === 'new-score'
                      ? 'Neue Partitur (readScore)'
                      : 'In aktuelle Partitur laden'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Ausführungsmodus:</span>{' '}
                  <span className="font-mono text-slate-900">
                    Direkter CLI-Aufruf (omr-bridge-cli.mjs, kein Port)
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Ziel-DPI:</span>{' '}
                  <span className="font-mono tabular-nums text-slate-900">
                    {project.pluginConfig.dpiTarget} DPI
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold text-slate-900">
                3. Funktionale Anforderungen (Live-Sync)
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3 font-medium">ID</th>
                      <th className="py-2 px-3 font-medium">Anforderung</th>
                      <th className="py-2 px-3 font-medium">Kategorie</th>
                      <th className="py-2 px-3 font-medium">Priorität</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {project.requirements.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {r.code}
                        </td>
                        <td className="py-2 px-3 text-slate-900 font-medium">{r.title}</td>
                        <td className="py-2 px-3 text-slate-600">{r.category}</td>
                        <td className="py-2 px-3 text-slate-700">{r.priority}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                4. Nicht-funktionale Anforderungen
              </h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-700">
                {project.nonFunctionalReqs.map((nfr, idx) => (
                  <li key={idx}>{nfr}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">
                5. Änderungsprotokoll (Changelog)
              </h3>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {project.changelog.map((c) => (
                  <div key={c.id} className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">v{c.version}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="text-slate-700">{c.summary}</span>
                    </div>
                    <span className="text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                      {c.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
