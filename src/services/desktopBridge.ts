import type {
  ChordNotationMode,
  ChordSearchBand,
  GuidedArc,
  GuidedBarline,
  GuidedBeam,
  GuidedBeamSpan,
  GuidedClefItem,
  GuidedHarmonyItem,
  GuidedKeySignatureBox,
  GuidedLedgerLine,
  GuidedLyricItem,
  GuidedNotehead,
  GuidedOmrSessionState,
  GuidedRest,
  GuidedStaffSystem,
  GuidedStepId,
  GuidedTimeSignature,
  LyricOcrLanguage,
  LyricSearchBand,
  UiLanguage,
} from '../types/omr.ts';
import {
  sanitizeGitHubHttpsUrl,
  type GitHubUpdateCheckResult,
} from '../utils/githubUpdateChecker.ts';
import { isEditableKeyboardTarget } from '../utils/keyboard.ts';
import {
  detectHarmoniesInTauri,
  detectInstrumentsInTauri,
  detectLyricsInTauri,
} from './tauriOcrEngine.ts';

interface TauriInternals {
  invoke: <T = unknown>(command: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export interface DesktopStatusResponse {
  standalone?: boolean;
  isPortable?: boolean;
  appVersion?: string;
  uiLanguage?: UiLanguage;
  musescoreDetectedPath?: string | null;
  configuredMuseScorePath?: string;
  autoCheckUpdates?: boolean;
  githubRepo?: string;
}

export interface DesktopSettingsPayload {
  uiLanguage?: UiLanguage;
  musescorePath?: string | null;
  autoCheckUpdates?: boolean;
}

export interface DesktopSettingsResponse {
  uiLanguage?: UiLanguage;
  musescoreDetectedPath?: string | null;
  configuredMuseScorePath?: string;
  autoCheckUpdates?: boolean;
  error?: string;
}

export interface OpenInMuseScorePayload {
  title: string;
  musicXml: string;
}

export interface OpenInMuseScoreResponse {
  openedInMuseScore?: boolean;
  filePath: string;
  message?: string;
  error?: string;
}

export interface GuidedOmrInitPayload {
  fileBase64: string;
  mimeType: string;
  filename: string;
}

export interface GuidedStepRequestPayload {
  sessionId: string;
  fileBase64?: string | null;
  mimeType?: string | null;
  filename: string;
  targetStep: GuidedStepId;
  systems: GuidedStaffSystem[];
  barlines: GuidedBarline[];
  noteheads: GuidedNotehead[];
  ledgerLines?: GuidedLedgerLine[];
  beamSpans?: GuidedBeamSpan[];
  beams: GuidedBeam[];
  rests: GuidedRest[];
  arcs: GuidedArc[];
  clefs: GuidedClefItem[];
  keyFifths: number;
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
}

export type GuidedStepResponse = Partial<GuidedOmrSessionState> & {
  sessionId?: string;
  error?: string;
};

export interface DetectInstrumentsPayload {
  sessionId: string;
  fileBase64?: string | null;
  mimeType?: string | null;
  filename: string;
  systems: GuidedStaffSystem[];
  overwriteExisting: boolean;
}

export interface DetectInstrumentsResponse {
  sessionId?: string;
  systems?: GuidedStaffSystem[];
  detectedCount?: number;
  error?: string;
}

export interface DetectHarmoniesPayload {
  sessionId: string;
  fileBase64?: string;
  mimeType?: string;
  filename: string;
  systems: GuidedStaffSystem[];
  clefs: GuidedClefItem[];
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  noteheads: GuidedNotehead[];
  rests: GuidedRest[];
  notationMode: ChordNotationMode;
  searchBands?: Record<string, ChordSearchBand>;
}

export interface DetectHarmoniesResponse {
  sessionId?: string;
  harmonies?: GuidedHarmonyItem[];
  detectedNotation?: 'de' | 'en';
  scannedClusters?: number;
  resolvedSearchBands?: Record<string, ChordSearchBand>;
  error?: string;
}

export interface DetectLyricBandsPayload {
  sessionId: string;
  fileBase64?: string;
  mimeType?: string;
  filename: string;
  systems: GuidedStaffSystem[];
  clefs: GuidedClefItem[];
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  barlines: GuidedBarline[];
  beams: GuidedBeam[];
  arcs: GuidedArc[];
  noteheads: GuidedNotehead[];
  harmonies: GuidedHarmonyItem[];
  chordSearchBands?: Record<string, ChordSearchBand>;
  searchBands?: Record<string, LyricSearchBand>;
}

export interface DetectLyricBandsResponse {
  sessionId?: string;
  resolvedSearchBands?: Record<string, LyricSearchBand>;
  error?: string;
}

export interface DetectLyricsPayload {
  sessionId: string;
  fileBase64?: string;
  mimeType?: string;
  filename: string;
  systems: GuidedStaffSystem[];
  clefs: GuidedClefItem[];
  keyBoxes: GuidedKeySignatureBox[];
  timeSignature?: GuidedTimeSignature;
  timeSignatures?: GuidedTimeSignature[];
  barlines: GuidedBarline[];
  beams: GuidedBeam[];
  arcs: GuidedArc[];
  noteheads: GuidedNotehead[];
  rests: GuidedRest[];
  harmonies: GuidedHarmonyItem[];
  chordSearchBands?: Record<string, ChordSearchBand>;
  searchBands?: Record<string, LyricSearchBand>;
  language: LyricOcrLanguage;
}

export interface DetectLyricsResponse {
  sessionId?: string;
  lyrics?: GuidedLyricItem[];
  verseCount?: number;
  scannedClusters?: number;
  resolvedSearchBands?: Record<string, LyricSearchBand>;
  error?: string;
}

export interface RequestOptions {
  signal?: AbortSignal;
  fallbackError?: string;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.__TAURI_INTERNALS__?.invoke === 'function'
  );
}

function createAbortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function normalizeError(err: unknown, fallback: string): Error {
  if (err instanceof Error) return err;
  if (typeof err === 'string' && err.trim()) return new Error(err);
  if (err && typeof err === 'object' && 'error' in err && typeof (err as { error?: unknown }).error === 'string') {
    return new Error((err as { error: string }).error);
  }
  return new Error(fallback);
}

async function invokeTauri<T>(
  command: string,
  args: Record<string, unknown> | undefined,
  options?: RequestOptions
): Promise<T> {
  const invoke = window.__TAURI_INTERNALS__?.invoke;
  if (typeof invoke !== 'function') {
    throw new Error('Tauri IPC runtime is unavailable.');
  }
  try {
    return await withAbortSignal(invoke<T>(command, args), options?.signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw normalizeError(err, options?.fallbackError ?? `IPC command ${command} failed.`);
  }
}

async function fetchJson<T>(
  url: string,
  init: RequestInit,
  options?: RequestOptions
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: options?.signal,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || options?.fallbackError || `HTTP ${res.status}`);
  }
  return data;
}

export async function getDesktopStatus(): Promise<DesktopStatusResponse | null> {
  if (isTauriRuntime()) {
    try {
      return await invokeTauri<DesktopStatusResponse>('get_desktop_status', undefined);
    } catch {
      return null;
    }
  }
  const res = await fetch('/api/desktop/status');
  if (!res.ok) return null;
  return (await res.json()) as DesktopStatusResponse;
}

export async function sendDesktopHeartbeat(): Promise<void> {
  if (isTauriRuntime()) {
    await invokeTauri<void>('desktop_heartbeat', undefined);
    return;
  }
  await fetch('/api/desktop/heartbeat', { method: 'POST' });
}

export async function updateDesktopSettings(
  payload: DesktopSettingsPayload,
  fallbackError?: string
): Promise<DesktopSettingsResponse> {
  if (isTauriRuntime()) {
    return invokeTauri<DesktopSettingsResponse>('update_desktop_settings', { payload }, { fallbackError });
  }
  return fetchJson<DesktopSettingsResponse>(
    '/api/desktop/settings',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { fallbackError }
  );
}

export async function checkDesktopUpdates(): Promise<GitHubUpdateCheckResult> {
  if (isTauriRuntime()) {
    return invokeTauri<GitHubUpdateCheckResult>('check_desktop_updates', undefined, {
      fallbackError: 'GitHub update check failed.',
    });
  }
  return fetchJson<GitHubUpdateCheckResult>(
    '/api/desktop/check-updates',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
    { fallbackError: 'GitHub update check failed.' }
  );
}

export async function openInMuseScore(
  payload: OpenInMuseScorePayload,
  fallbackError?: string
): Promise<OpenInMuseScoreResponse> {
  if (isTauriRuntime()) {
    return invokeTauri<OpenInMuseScoreResponse>('open_in_musescore', { payload }, { fallbackError });
  }
  return fetchJson<OpenInMuseScoreResponse>(
    '/api/desktop/open-in-musescore',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { fallbackError }
  );
}

export async function initGuidedOmr(
  payload: GuidedOmrInitPayload,
  formatHttpError?: (status: number) => string
): Promise<GuidedOmrSessionState> {
  if (isTauriRuntime()) {
    return invokeTauri<GuidedOmrSessionState>('omr_guided_init', { payload });
  }
  const response = await fetch('/api/omr/guided/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as GuidedOmrSessionState & { error?: string };
  if (!response.ok) {
    throw new Error(
      data?.error || (formatHttpError ? formatHttpError(response.status) : `HTTP ${response.status}`)
    );
  }
  return data;
}

export async function runGuidedStep(
  payload: GuidedStepRequestPayload,
  options?: RequestOptions
): Promise<GuidedStepResponse> {
  if (isTauriRuntime()) {
    return invokeTauri<GuidedStepResponse>('omr_guided_step', { payload }, options);
  }
  return fetchJson<GuidedStepResponse>(
    '/api/omr/guided/step',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    options
  );
}

export async function detectInstruments(
  payload: DetectInstrumentsPayload,
  options?: RequestOptions
): Promise<DetectInstrumentsResponse> {
  if (isTauriRuntime()) {
    const invoke = window.__TAURI_INTERNALS__!.invoke;
    return withAbortSignal(detectInstrumentsInTauri(invoke, payload), options?.signal);
  }
  return fetchJson<DetectInstrumentsResponse>(
    '/api/omr/guided/detect-instruments',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    options
  );
}

export async function detectHarmonies(
  payload: DetectHarmoniesPayload,
  options?: RequestOptions
): Promise<DetectHarmoniesResponse> {
  if (isTauriRuntime()) {
    const invoke = window.__TAURI_INTERNALS__!.invoke;
    return withAbortSignal(detectHarmoniesInTauri(invoke, payload), options?.signal);
  }
  return fetchJson<DetectHarmoniesResponse>(
    '/api/omr/guided/harmonies',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    options
  );
}

export async function detectLyricBands(
  payload: DetectLyricBandsPayload,
  options?: RequestOptions
): Promise<DetectLyricBandsResponse> {
  if (isTauriRuntime()) {
    return invokeTauri<DetectLyricBandsResponse>('omr_detect_lyric_bands', { payload }, options);
  }
  return fetchJson<DetectLyricBandsResponse>(
    '/api/omr/guided/lyric-bands',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    options
  );
}

export async function detectLyrics(
  payload: DetectLyricsPayload,
  options?: RequestOptions
): Promise<DetectLyricsResponse> {
  if (isTauriRuntime()) {
    const invoke = window.__TAURI_INTERNALS__!.invoke;
    return withAbortSignal(detectLyricsInTauri(invoke, payload), options?.signal);
  }
  return fetchJson<DetectLyricsResponse>(
    '/api/omr/guided/lyrics',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    options
  );
}

export async function openExternalGitHubUrl(url: string): Promise<void> {
  const safeUrl = sanitizeGitHubHttpsUrl(url);
  if (!safeUrl) {
    throw new Error('Blocked external URL: only allowlisted HTTPS GitHub links may be opened.');
  }
  if (isTauriRuntime()) {
    await invokeTauri<void>('open_external_url', { url: safeUrl });
    return;
  }
  window.open(safeUrl, '_blank', 'noopener,noreferrer');
}

let pendingFocusRestoreTimers: number[] = [];

export function restoreDesktopWindowFocus(): void {
  if (typeof document !== 'undefined') {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.type === 'file') {
      active.blur();
    }
  }
  if (typeof window !== 'undefined' && typeof window.focus === 'function') {
    window.focus();
  }
  if (isTauriRuntime()) {
    void invokeTauri<void>('focus_main_window', undefined).catch(() => {
      // Ignore transient focus errors if the window is closing or unavailable.
    });
  }
}

export function restoreDesktopWindowFocusAfterDialog(): void {
  if (typeof window !== 'undefined') {
    for (const id of pendingFocusRestoreTimers) {
      window.clearTimeout(id);
    }
    pendingFocusRestoreTimers = [];
  }
  restoreDesktopWindowFocus();
  if (typeof window === 'undefined' || !isTauriRuntime()) {
    return;
  }
  for (const delayMs of [80, 220]) {
    const timerId = window.setTimeout(() => {
      pendingFocusRestoreTimers = pendingFocusRestoreTimers.filter((id) => id !== timerId);
      if (
        typeof document !== 'undefined' &&
        (document.visibilityState !== 'visible' || isEditableKeyboardTarget(document.activeElement))
      ) {
        return;
      }
      restoreDesktopWindowFocus();
    }, delayMs);
    pendingFocusRestoreTimers.push(timerId);
  }
}
