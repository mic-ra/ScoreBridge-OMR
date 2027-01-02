import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  Globe,
  Keyboard,
  Maximize,
  Minimize,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type { UiLanguage } from './types/omr.ts';
import {
  STORAGE_UI_LANG_KEY,
  getAppShellStrings,
  getWorkbenchStrings,
  normalizeUiLanguage,
} from './utils/i18n.ts';
import {
  FIXED_GITHUB_REPO,
  FIXED_GITHUB_REPO_URL,
  sanitizeGitHubHttpsUrl,
  type GitHubUpdateCheckResult,
} from './utils/githubUpdateChecker.ts';
import { isEditableKeyboardTarget } from './utils/keyboard.ts';
import { UiLanguageProvider } from './context/UiLanguageContext.tsx';
import { LanguageFlagDropdown } from './components/LanguageFlagDropdown.tsx';
import {
  checkDesktopUpdates,
  getDesktopStatus,
  isTauriRuntime,
  openExternalGitHubUrl,
  sendDesktopHeartbeat,
  updateDesktopSettings,
} from './services/desktopBridge.ts';
import { OmrScannerView } from './components/OmrScannerView.tsx';
import { ShortcutCheatsheetModal } from './components/ShortcutCheatsheetModal.tsx';

const FALLBACK_APP_VERSION =
  (import.meta.env.VITE_APP_VERSION || '3.2.3').replace(/^v/i, '');
const STORAGE_AUTO_CHECK_UPDATES_KEY = 'scorebridge_auto_check_updates_v1';

export default function App() {
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [isAppFullscreen, setIsAppFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(() => {
    try {
      return normalizeUiLanguage(localStorage.getItem(STORAGE_UI_LANG_KEY));
    } catch {
      return 'en';
    }
  });
  const t = getAppShellStrings(uiLanguage);
  const wt = getWorkbenchStrings(uiLanguage);

  const [isStandaloneDesktop, setIsStandaloneDesktop] = useState(false);
  const [installedAppVersion, setInstalledAppVersion] = useState(FALLBACK_APP_VERSION);
  const [musescorePathInput, setMusescorePathInput] = useState('');
  const [musescoreDetectedPath, setMusescoreDetectedPath] = useState<string | null>(null);
  const [isSavingDesktopSettings, setIsSavingDesktopSettings] = useState(false);
  const [desktopSettingsError, setDesktopSettingsError] = useState<string | null>(null);
  const [desktopSettingsSaved, setDesktopSettingsSaved] = useState(false);

  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUTO_CHECK_UPDATES_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // Ignore storage read error
    }
    return true;
  });
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<GitHubUpdateCheckResult | null>(null);
  const [updateCheckError, setUpdateCheckError] = useState<string | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const startupUpdateCheckRanRef = useRef(false);

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  useEffect(() => {
    const cleanVersion = installedAppVersion.trim().replace(/^v/i, '') || FALLBACK_APP_VERSION;
    document.title = `ScoreBridge OMR - ${cleanVersion}`;
  }, [installedAppVersion]);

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

  const toggleAppFullscreen = useCallback(() => {
    if (document.fullscreenElement || isAppFullscreen) {
      setIsAppFullscreen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      return;
    }
    setIsAppFullscreen(true);
    const rootEl = document.documentElement;
    if (rootEl && rootEl.requestFullscreen) {
      rootEl.requestFullscreen().catch(() => {});
    }
  }, [isAppFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsAppFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const isTyping = isEditableKeyboardTarget(e.target);

      if (
        !isTyping &&
        !(e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.shiftKey &&
        e.key.toLowerCase() === 'f' &&
        !shortcutsModalOpen &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        toggleAppFullscreen();
        return;
      }

      if (
        e.key === 'Escape' &&
        isAppFullscreen &&
        !settingsMenuOpen &&
        !shortcutsModalOpen &&
        !document.querySelector('[role="dialog"]')
      ) {
        setIsAppFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    const preventFileNavigation = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    window.addEventListener('dragover', preventFileNavigation);
    window.addEventListener('drop', preventFileNavigation);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('dragover', preventFileNavigation);
      window.removeEventListener('drop', preventFileNavigation);
    };
  }, [isAppFullscreen, settingsMenuOpen, shortcutsModalOpen, toggleAppFullscreen]);

  const runUpdateCheck = useCallback(async (silent: boolean) => {
    setIsCheckingUpdates(true);
    if (!silent) {
      setUpdateCheckError(null);
    }
    try {
      const typed = await checkDesktopUpdates();
      setUpdateCheckResult(typed);
      setUpdateCheckError(null);
      if (typed.updateAvailable) {
        setUpdateBannerDismissed(false);
      }
    } catch (err) {
      if (!silent) {
        setUpdateCheckResult(null);
        setUpdateCheckError(
          err instanceof Error ? err.message : 'GitHub update check failed.'
        );
      }
    } finally {
      setIsCheckingUpdates(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getDesktopStatus()
      .then((status) => {
        if (cancelled) return;
        let effectiveAutoCheck = autoCheckUpdates;
        if (status) {
          setIsStandaloneDesktop(Boolean(status.standalone));
          if (typeof status.appVersion === 'string' && status.appVersion.trim()) {
            setInstalledAppVersion(status.appVersion.trim());
          }
          setMusescoreDetectedPath(status.musescoreDetectedPath ?? null);
          if (typeof status.configuredMuseScorePath === 'string') {
            setMusescorePathInput(status.configuredMuseScorePath);
          }
          if (typeof status.autoCheckUpdates === 'boolean') {
            effectiveAutoCheck = status.autoCheckUpdates;
            setAutoCheckUpdates(status.autoCheckUpdates);
            try {
              localStorage.setItem(
                STORAGE_AUTO_CHECK_UPDATES_KEY,
                String(status.autoCheckUpdates)
              );
            } catch {
              // Ignore storage quota issues
            }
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
        }

        if (effectiveAutoCheck && !startupUpdateCheckRanRef.current) {
          startupUpdateCheckRanRef.current = true;
          void runUpdateCheck(true);
        }
      })
      .catch(() => {
        if (!cancelled && autoCheckUpdates && !startupUpdateCheckRanRef.current) {
          startupUpdateCheckRanRef.current = true;
          void runUpdateCheck(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [runUpdateCheck]);

  useEffect(() => {
    if (!isStandaloneDesktop) return;
    const sendHeartbeat = () => {
      sendDesktopHeartbeat().catch(() => {
        // Ignore transient disconnect
      });
    };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 15_000);
    return () => window.clearInterval(timer);
  }, [isStandaloneDesktop]);

  const handleSelectUiLanguage = (nextLang: UiLanguage) => {
    const normalized = normalizeUiLanguage(nextLang);
    setUiLanguage(normalized);
    try {
      localStorage.setItem(STORAGE_UI_LANG_KEY, normalized);
    } catch {
      // Ignore storage quota issues
    }
    updateDesktopSettings({ uiLanguage: normalized }).catch(() => {
      // Non-fatal in preview without desktop config write
    });
    setSettingsMenuOpen(false);
  };

  const handleSaveMuseScorePath = async () => {
    if (isSavingDesktopSettings) return;
    setIsSavingDesktopSettings(true);
    setDesktopSettingsError(null);
    setDesktopSettingsSaved(false);
    try {
      const trimmed = musescorePathInput.trim();
      const data = await updateDesktopSettings(
        {
          uiLanguage,
          musescorePath: trimmed || null,
        },
        'MuseScore-Pfad konnte nicht gespeichert werden.'
      );
      setMusescoreDetectedPath(data.musescoreDetectedPath ?? null);
      setDesktopSettingsSaved(true);
      window.setTimeout(() => setDesktopSettingsSaved(false), 2000);
    } catch (err) {
      setDesktopSettingsError(
        err instanceof Error ? err.message : 'MuseScore-Pfad konnte nicht gespeichert werden.'
      );
    } finally {
      setIsSavingDesktopSettings(false);
    }
  };

  const handleToggleAutoCheckUpdates = async () => {
    const nextValue = !autoCheckUpdates;
    setAutoCheckUpdates(nextValue);
    try {
      localStorage.setItem(STORAGE_AUTO_CHECK_UPDATES_KEY, String(nextValue));
    } catch {
      // Ignore storage quota issues
    }
    updateDesktopSettings({ autoCheckUpdates: nextValue }).catch(() => {
      // Non-fatal in preview without desktop config write
    });

    if (nextValue && !updateCheckResult) {
      void runUpdateCheck(true);
    }
  };

  const handleCheckForUpdates = async () => {
    if (isCheckingUpdates) return;
    await runUpdateCheck(false);
  };

  const handleExternalGitHubClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    safeUrl: string
  ) => {
    if (!isTauriRuntime()) return;
    e.preventDefault();
    void openExternalGitHubUrl(safeUrl).catch(() => {
      // Blocked or failed external browser handoff is ignored silently
    });
  };

  const settingsControl = (
    <div className="shrink-0 h-8 flex items-center gap-2">
      <button
        type="button"
        onClick={toggleAppFullscreen}
        aria-pressed={isAppFullscreen}
        title={isAppFullscreen ? wt.exitFullscreenTitle : wt.enterFullscreenTitle}
        aria-label={isAppFullscreen ? wt.exitFullscreenAria : wt.enterFullscreenAria}
        className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
          isAppFullscreen
            ? 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800'
            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        {isAppFullscreen ? (
          <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
        )}
      </button>

      <div className="relative shrink-0" ref={settingsRef}>
        <button
          type="button"
          onClick={() => setSettingsMenuOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={settingsMenuOpen}
          aria-label={t.settings}
          title={t.settingsTitle}
        className={`h-8 px-3 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
          className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-4rem)] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-50 space-y-4"
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <img src="/favicon.svg" alt="" className="w-4 h-4 rounded-xs shrink-0" aria-hidden="true" />
              {t.settingsTitle}
            </span>
            <button
              type="button"
              onClick={() => setSettingsMenuOpen(false)}
              className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label={t.closeMenuAria}
              title={t.closeMenuAria}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              {t.languageLabel}
            </label>
            <LanguageFlagDropdown
              value={uiLanguage}
              onChange={handleSelectUiLanguage}
              englishLabel={t.languageEnglish}
              germanLabel={t.languageGerman}
              defaultBadge={t.defaultBadge}
              ariaLabel={t.languageLabel}
            />
            <p className="text-[11px] leading-snug text-slate-500 pt-0.5">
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
                title={t.musescorePathLabel}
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

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              {t.shortcutsSectionTitle}
            </span>
            <button
              type="button"
              onClick={() => {
                setSettingsMenuOpen(false);
                setShortcutsModalOpen(true);
              }}
              title={t.shortcutsOpenTitle}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.shortcutsOpenButton}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                {t.updatesSectionTitle}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {t.updatesCurrentVersion} v{installedAppVersion}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 py-0.5">
              <div className="min-w-0">
                <span
                  id="auto-update-switch-label"
                  className="block text-[11px] font-medium text-slate-700"
                >
                  {t.updatesAutoLabel}
                </span>
                <span className="block text-[10px] text-slate-500">
                  {t.updatesAutoDefaultHint}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoCheckUpdates}
                aria-labelledby="auto-update-switch-label"
                title={t.updatesAutoLabel}
                onClick={() => void handleToggleAutoCheckUpdates()}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  autoCheckUpdates
                    ? 'bg-blue-700 border-blue-700'
                    : 'bg-slate-200 border-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    autoCheckUpdates ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <a
                href={FIXED_GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleExternalGitHubClick(e, FIXED_GITHUB_REPO_URL)}
                className="min-w-0 truncate text-[11px] font-mono text-slate-600 hover:text-blue-700 underline underline-offset-2"
                title={FIXED_GITHUB_REPO_URL}
              >
                {FIXED_GITHUB_REPO}
              </a>
              <button
                type="button"
                disabled={isCheckingUpdates}
                onClick={() => void handleCheckForUpdates()}
                title={t.updatesCheckButton}
                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isCheckingUpdates ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {isCheckingUpdates ? t.updatesCheckingButton : t.updatesCheckButton}
                </span>
              </button>
            </div>

            <p className="text-[11px] leading-snug text-slate-500">
              {autoCheckUpdates ? t.updatesHintAuto : t.updatesHintManual}
            </p>

            {updateCheckError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{updateCheckError}</span>
              </div>
            )}

            {updateCheckResult && (
              <div
                className={`rounded-lg border p-2.5 space-y-2 text-[11px] ${
                  updateCheckResult.updateAvailable
                    ? 'border-blue-200 bg-blue-50/70 text-slate-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-slate-900">
                    {updateCheckResult.updateAvailable ? (
                      <Download className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {updateCheckResult.source === 'none'
                        ? t.updatesNoReleasesTitle
                        : updateCheckResult.updateAvailable
                          ? `${t.updatesAvailableTitle}: v${updateCheckResult.latestVersion}`
                          : `${t.updatesUpToDateTitle} (v${updateCheckResult.currentVersion})`}
                    </span>
                  </div>
                  {updateCheckResult.publishedAt && (
                    <span className="text-[10px] tabular-nums text-slate-500 whitespace-nowrap">
                      {updateCheckResult.publishedAt.slice(0, 10)}
                    </span>
                  )}
                </div>

                {updateCheckResult.notesPreview && updateCheckResult.updateAvailable && (
                  <p className="text-[11px] text-slate-600 line-clamp-3 whitespace-pre-line">
                    {updateCheckResult.notesPreview}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {updateCheckResult.assets
                    .filter((a) => a.kind === 'installer' || a.kind === 'portable')
                    .map((asset) => {
                      const safeUrl = sanitizeGitHubHttpsUrl(asset.downloadUrl);
                      if (!safeUrl) return null;
                      const label =
                        asset.kind === 'installer'
                          ? t.updatesDownloadInstaller
                          : t.updatesDownloadPortable;
                      const sizeMb =
                        asset.sizeBytes > 0
                          ? ` (${(asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                          : '';
                      return (
                        <a
                          key={asset.name}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => handleExternalGitHubClick(e, safeUrl)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-medium whitespace-nowrap"
                        >
                          <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>
                            {label}
                            {sizeMb}
                          </span>
                        </a>
                      );
                    })}
                  {(() => {
                    const safeReleaseUrl = sanitizeGitHubHttpsUrl(updateCheckResult.releaseUrl);
                    if (!safeReleaseUrl) return null;
                    return (
                      <a
                        href={safeReleaseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => handleExternalGitHubClick(e, safeReleaseUrl)}
                        className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-medium underline underline-offset-2 whitespace-nowrap"
                      >
                        <span>{t.updatesOpenRelease}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );

  const updateBanner =
    updateCheckResult?.updateAvailable && !updateBannerDismissed ? (
      <div className="w-full border-b border-blue-200 bg-blue-50/90 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <Download className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-900">
            {t.updatesAvailableTitle}: v{updateCheckResult.latestVersion}
          </span>
          <span className="text-slate-500 tabular-nums">
            ({t.updatesCurrentVersion} v{updateCheckResult.currentVersion})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {updateCheckResult.assets
            .filter((a) => a.kind === 'installer' || a.kind === 'portable')
            .map((asset) => {
              const safeUrl = sanitizeGitHubHttpsUrl(asset.downloadUrl);
              if (!safeUrl) return null;
              const label =
                asset.kind === 'installer'
                  ? t.updatesDownloadInstaller
                  : t.updatesDownloadPortable;
              return (
                <a
                  key={asset.name}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleExternalGitHubClick(e, safeUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-medium whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </a>
              );
            })}
          {(() => {
            const safeReleaseUrl = sanitizeGitHubHttpsUrl(updateCheckResult.releaseUrl);
            if (!safeReleaseUrl) return null;
            return (
              <a
                href={safeReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => handleExternalGitHubClick(e, safeReleaseUrl)}
                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-medium underline underline-offset-2 whitespace-nowrap"
              >
                <span>{t.updatesOpenRelease}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            );
          })()}
          <button
            type="button"
            onClick={() => setUpdateBannerDismissed(true)}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label={t.updatesDismissAria}
            title={t.updatesDismissAria}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    ) : null;

  return (
    <UiLanguageProvider language={uiLanguage}>
      <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900">
        <main className="flex-1 min-h-0 flex flex-col w-full overflow-hidden">
          <OmrScannerView headerEndSlot={settingsControl} topBanner={updateBanner} />
        </main>
        <ShortcutCheatsheetModal
          isOpen={shortcutsModalOpen}
          onClose={() => setShortcutsModalOpen(false)}
          language={uiLanguage}
        />
      </div>
    </UiLanguageProvider>
  );
}
