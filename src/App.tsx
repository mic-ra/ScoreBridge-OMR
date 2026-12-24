import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Globe,
  Menu,
  Music,
  ScanLine,
  Settings,
  X,
} from 'lucide-react';
import type {
  OmrScoreResult,
  ProjectState,
  UiLanguage,
} from './types/omr.ts';
import { DEFAULT_PROJECT_STATE, generatePrdMarkdown } from './data/projectDefaults.ts';
import {
  STORAGE_UI_LANG_KEY,
  getAppShellStrings,
  normalizeUiLanguage,
} from './utils/i18n.ts';
import { OmrScannerView } from './components/OmrScannerView.tsx';
import { PrdDocumentView } from './components/PrdDocumentView.tsx';

type ActiveView = 'omr' | 'prd';

const STORAGE_PROJECT_KEY = 'scorebridge_project_state_v1';
const STORAGE_PRD_KEY = 'scorebridge_prd_markdown_v1';

const NAV_ITEMS: { id: ActiveView; icon: typeof ScanLine }[] = [
  { id: 'omr', icon: ScanLine },
  { id: 'prd', icon: FileText },
];

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function normalizeLoadedProject(raw: unknown): ProjectState {
  if (!raw || typeof raw !== 'object') return DEFAULT_PROJECT_STATE;
  const candidate = raw as ProjectState & { pluginConfig?: Partial<ProjectState['desktopConfig']> };
  if (!candidate.desktopConfig) {
    return {
      ...DEFAULT_PROJECT_STATE,
      ...candidate,
      desktopConfig: {
        ...DEFAULT_PROJECT_STATE.desktopConfig,
        ...(candidate.pluginConfig ?? {}),
      },
    };
  }
  return candidate;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('omr');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(() => {
    try {
      return normalizeUiLanguage(localStorage.getItem(STORAGE_UI_LANG_KEY));
    } catch {
      return 'en';
    }
  });
  const t = getAppShellStrings(uiLanguage);

  const [isStandaloneDesktop, setIsStandaloneDesktop] = useState(false);
  const [musescorePathInput, setMusescorePathInput] = useState('');
  const [musescoreDetectedPath, setMusescoreDetectedPath] = useState<string | null>(null);
  const [isSavingDesktopSettings, setIsSavingDesktopSettings] = useState(false);
  const [desktopSettingsError, setDesktopSettingsError] = useState<string | null>(null);
  const [desktopSettingsSaved, setDesktopSettingsSaved] = useState(false);

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  useEffect(() => {
    if (!settingsMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsMenuOpen]);

  const [project, setProject] = useState<ProjectState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROJECT_KEY);
      if (saved) return normalizeLoadedProject(JSON.parse(saved));
    } catch {
      // Fallback to default
    }
    return DEFAULT_PROJECT_STATE;
  });

  const [prdMarkdown, setPrdMarkdown] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PRD_KEY);
      if (saved) return saved;
    } catch {
      // Fallback to generated
    }
    return generatePrdMarkdown(DEFAULT_PROJECT_STATE);
  });

  const [isSavingPrd, setIsSavingPrd] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/project')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.state) return;
        const normalized = normalizeLoadedProject(data.state);
        setProject(normalized);
        if (typeof data.prdMarkdown === 'string') {
          setPrdMarkdown(data.prdMarkdown);
        }
        try {
          localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(normalized));
          if (typeof data.prdMarkdown === 'string') {
            localStorage.setItem(STORAGE_PRD_KEY, data.prdMarkdown);
          }
        } catch {
          // Ignore storage quota issues
        }
      })
      .catch(() => {
        // Keep localStorage state if offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/desktop/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => {
        if (cancelled || !status) return;
        setIsStandaloneDesktop(Boolean(status.standalone));
        setMusescoreDetectedPath(status.musescoreDetectedPath ?? null);
        if (typeof status.configuredMuseScorePath === 'string') {
          setMusescorePathInput(status.configuredMuseScorePath);
        }
        if (status.standalone && (status.uiLanguage === 'de' || status.uiLanguage === 'en')) {
          try {
            if (!localStorage.getItem(STORAGE_UI_LANG_KEY)) {
              setUiLanguage(status.uiLanguage);
            }
          } catch {
            setUiLanguage(status.uiLanguage);
          }
        }
      })
      .catch(() => {
        // Ignore if status endpoint is unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isStandaloneDesktop) return;
    const sendHeartbeat = () => {
      fetch('/api/desktop/heartbeat', { method: 'POST' }).catch(() => {
        // Ignore transient disconnect
      });
    };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 15_000);
    return () => window.clearInterval(timer);
  }, [isStandaloneDesktop]);

  const persistProjectAndPrd = useCallback(
    async (nextProject: ProjectState, customMarkdown?: string) => {
      const nextMarkdown = customMarkdown ?? generatePrdMarkdown(nextProject);
      setProject(nextProject);
      setPrdMarkdown(nextMarkdown);

      try {
        localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(nextProject));
        localStorage.setItem(STORAGE_PRD_KEY, nextMarkdown);
      } catch {
        // Ignore storage quota issues
      }

      setIsSavingPrd(true);
      try {
        const res = await fetch('/api/project', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: nextProject, prdMarkdown: nextMarkdown }),
        });
        if (res.ok) {
          const d = new Date();
          setLastSavedAt(
            `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
          );
        }
      } catch {
        // Offline fallback already saved to localStorage
      } finally {
        setIsSavingPrd(false);
      }
    },
    []
  );

  const appendChangelog = (
    base: ProjectState,
    summary: string
  ): ProjectState => {
    const parts = base.prdVersion.split('.').map((p) => parseInt(p, 10));
    const nextPatch = Number.isFinite(parts[2]) ? parts[2] + 1 : 1;
    const nextVersion = `${parts[0] || 2}.${parts[1] || 0}.${nextPatch}`;
    const entry = {
      id: `chg-${Date.now()}`,
      timestamp: nowTimestamp(),
      version: nextVersion,
      summary,
      author: 'Desktop-Nutzer',
    };
    return {
      ...base,
      prdVersion: nextVersion,
      lastUpdated: new Date().toISOString().slice(0, 10),
      changelog: [entry, ...base.changelog.slice(0, 24)],
    };
  };

  const handleSelectUiLanguage = (nextLang: UiLanguage) => {
    const normalized = normalizeUiLanguage(nextLang);
    setUiLanguage(normalized);
    try {
      localStorage.setItem(STORAGE_UI_LANG_KEY, normalized);
    } catch {
      // Ignore storage quota issues
    }
    fetch('/api/desktop/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uiLanguage: normalized }),
    }).catch(() => {
      // Non-fatal in preview without desktop config write
    });

    if ((project.desktopConfig.uiLanguage ?? 'en') !== normalized) {
      const updated = appendChangelog(
        { ...project, desktopConfig: { ...project.desktopConfig, uiLanguage: normalized } },
        `Sprache über Einstellungsmenü auf „${normalized === 'de' ? 'Deutsch' : 'English'}“ umgestellt.`
      );
      persistProjectAndPrd(updated);
    }
    setSettingsMenuOpen(false);
  };

  const handleSaveMuseScorePath = async () => {
    if (isSavingDesktopSettings) return;
    setIsSavingDesktopSettings(true);
    setDesktopSettingsError(null);
    setDesktopSettingsSaved(false);
    try {
      const trimmed = musescorePathInput.trim();
      const res = await fetch('/api/desktop/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uiLanguage,
          musescorePath: trimmed || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'MuseScore-Pfad konnte nicht gespeichert werden.');
      }
      setMusescoreDetectedPath(data.musescoreDetectedPath ?? null);
      setDesktopSettingsSaved(true);
      const updated = appendChangelog(
        {
          ...project,
          desktopConfig: {
            ...project.desktopConfig,
            musescorePath: trimmed || undefined,
          },
        },
        trimmed
          ? `MuseScore-Programmpfad aktualisiert.`
          : `MuseScore-Programmpfad auf automatische Erkennung zurückgesetzt.`
      );
      persistProjectAndPrd(updated);
      window.setTimeout(() => setDesktopSettingsSaved(false), 2000);
    } catch (err) {
      setDesktopSettingsError(
        err instanceof Error ? err.message : 'MuseScore-Pfad konnte nicht gespeichert werden.'
      );
    } finally {
      setIsSavingDesktopSettings(false);
    }
  };

  const handleScoreRecognized = (score: OmrScoreResult) => {
    const updated = appendChangelog(
      project,
      `OMR-Workflow abgeschlossen: „${score.title}“ (${score.measures.length} Takte, ${score.timeBeats}/${score.timeBeatType}).`
    );
    persistProjectAndPrd(updated);
  };

  const activeNavLabel = t.nav[activeView];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <Music className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ScoreBridge OMR
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label={t.mainNavAria}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-700' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{t.nav[item.id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p className="font-medium text-slate-700">{t.sidebarFooterTitle}</p>
          <p className="tabular-nums">
            v{project.prdVersion} · 15-Schritte OMR
          </p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">ScoreBridge OMR</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label={t.closeMenuAria}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1" aria-label={t.mainNavAria}>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.nav[item.id]}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>{t.languageLabel}</span>
              </p>
              <div className="flex gap-2">
                {(['en', 'de'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleSelectUiLanguage(lang)}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      uiLanguage === lang
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {lang === 'en' ? t.languageEnglish : t.languageGerman}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, Settings on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label={t.openNavAria}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">{t.breadcrumbPrefix}</span>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => setSettingsMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={settingsMenuOpen}
                aria-label={t.settings}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settingsMenuOpen
                    ? 'bg-slate-100 border-slate-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>{t.settings}</span>
              </button>

              {settingsMenuOpen && (
                <div
                  role="menu"
                  aria-label={t.settingsTitle}
                  className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-50 space-y-4"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Settings className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      {t.settingsTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsMenuOpen(false)}
                      className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={t.closeMenuAria}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      {t.languageLabel}
                    </p>
                    <div className="space-y-1">
                      {(
                        [
                          { id: 'en', label: t.languageEnglish, isDefault: true },
                          { id: 'de', label: t.languageGerman, isDefault: false },
                        ] as const
                      ).map((opt) => {
                        const active = uiLanguage === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => handleSelectUiLanguage(opt.id)}
                            className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-blue-50 border-blue-200 text-blue-800 font-medium'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <span>{opt.label}</span>
                              {opt.isDefault && (
                                <span className="text-[10px] font-medium text-slate-500">
                                  ({t.defaultBadge})
                                </span>
                              )}
                            </span>
                            {active && (
                              <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] leading-snug text-slate-500 pt-1">
                      {t.languageHint}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <label
                      htmlFor="musescore-path-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      {t.musescorePathLabel}
                    </label>
                    <input
                      id="musescore-path-input"
                      type="text"
                      value={musescorePathInput}
                      onChange={(e) => {
                        setMusescorePathInput(e.target.value);
                        setDesktopSettingsError(null);
                      }}
                      placeholder={t.musescorePathPlaceholder}
                      className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900 font-mono"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] text-slate-500 truncate"
                        title={musescoreDetectedPath ?? undefined}
                      >
                        {musescoreDetectedPath
                          ? `${t.musescoreAutoDetected} ${musescoreDetectedPath}`
                          : t.musescoreNotDetected}
                      </span>
                      <button
                        type="button"
                        disabled={isSavingDesktopSettings}
                        onClick={handleSaveMuseScorePath}
                        className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSavingDesktopSettings
                          ? t.musescoreSaving
                          : desktopSettingsSaved
                            ? t.musescoreSaved
                            : t.musescoreSave}
                      </button>
                    </div>
                    {desktopSettingsError && (
                      <p className="text-[11px] text-red-700 leading-snug">
                        {desktopSettingsError}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] w-full mx-auto">
          {activeView === 'omr' && (
            <OmrScannerView onScoreRecognized={handleScoreRecognized} />
          )}

          {activeView === 'prd' && (
            <PrdDocumentView
              project={project}
              prdMarkdown={prdMarkdown}
              isSaving={isSavingPrd}
              lastSavedAt={lastSavedAt}
              onChangeMarkdown={(nextMd) => {
                setPrdMarkdown(nextMd);
                localStorage.setItem(STORAGE_PRD_KEY, nextMd);
              }}
              onRegenerateFromProject={() => persistProjectAndPrd(project)}
              onSaveToDisk={() => persistProjectAndPrd(project, prdMarkdown)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
