import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
} from 'lucide-react';
import type { WorkflowStepId } from '../utils/i18n.ts';
import { getStepsMeta, getWorkbenchStrings } from '../utils/i18n.ts';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';

export type AutoDetectStepStatus = 'pending' | 'running' | 'done' | 'warning' | 'error';

export interface AutoDetectProgressStep {
  stepId: WorkflowStepId;
  status: AutoDetectStepStatus;
  detail?: string;
}

export interface AutoDetectModalState {
  isOpen: boolean;
  isRunning: boolean;
  isCancelling: boolean;
  isComplete: boolean;
  errorMessage: string | null;
  warningMessage: string | null;
  lastCompletedStep: WorkflowStepId | null;
  startStep: WorkflowStepId;
  targetStep: WorkflowStepId;
  steps: AutoDetectProgressStep[];
}

interface AutoDetectProgressModalProps {
  state: AutoDetectModalState;
  onCancel: () => void;
  onClose: () => void;
  onOpenLastStep: (stepId: WorkflowStepId) => void;
}

export const AutoDetectProgressModal: React.FC<AutoDetectProgressModalProps> = ({
  state,
  onCancel,
  onClose,
  onOpenLastStep,
}) => {
  const uiLanguage = useUiLanguage();
  const wt = getWorkbenchStrings(uiLanguage);
  const stepsMeta = getStepsMeta(uiLanguage);

  useEffect(() => {
    if (!state.isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (state.isRunning) {
          onCancel();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state.isOpen, state.isRunning, onCancel, onClose]);

  if (!state.isOpen) return null;

  const totalSteps = state.steps.length || 12;
  const completedCount = state.steps.filter(
    (s) => s.status === 'done' || s.status === 'warning'
  ).length;
  const hasRunning = state.steps.some((s) => s.status === 'running');
  const rawPct = ((completedCount + (hasRunning ? 0.35 : 0)) / totalSteps) * 100;
  const progressPct = state.isComplete ? 100 : Math.min(99, Math.max(0, Math.round(rawPct)));

  const hasError = Boolean(state.errorMessage);
  const targetStepToOpen =
    state.lastCompletedStep && state.lastCompletedStep >= 2 ? state.lastCompletedStep : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-detect-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 pt-5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="auto-detect-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              {wt.autoDetectModalTitle}
            </h2>
            <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">
              {progressPct}%
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {wt.autoDetectModalSubtitle(state.targetStep, state.startStep)}
          </p>

          {/* Progress Bar */}
          <div className="mt-3.5 space-y-1.5">
            <div
              className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPct}
            >
              <div
                className={`h-full transition-all duration-300 ease-out rounded-full ${
                  hasError
                    ? 'bg-red-600'
                    : state.isComplete
                      ? 'bg-emerald-600'
                      : 'bg-blue-700'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Step Markers Track */}
            <div className="flex items-center justify-between gap-1 pt-0.5">
              {state.steps.map((s) => {
                const meta = stepsMeta[s.stepId - 1];
                const dotClass =
                  s.status === 'done'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : s.status === 'warning'
                      ? 'bg-amber-500 border-amber-500 text-white'
                      : s.status === 'running'
                        ? 'bg-blue-700 border-blue-700 text-white ring-2 ring-blue-200'
                        : s.status === 'error'
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-white border-slate-300 text-slate-400';
                return (
                  <span
                    key={s.stepId}
                    title={meta ? `${s.stepId}. ${meta.short}` : String(s.stepId)}
                    className={`w-6 h-6 rounded-full border text-[10px] font-mono tabular-nums font-semibold inline-flex items-center justify-center transition-colors ${dotClass}`}
                  >
                    {s.stepId}
                  </span>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 tabular-nums pt-0.5">
              {state.isComplete
                ? wt.autoDetectDone(state.targetStep)
                : wt.autoDetectProgressLabel(completedCount, totalSteps)}
            </p>
          </div>
        </div>

        {/* Step List */}
        <div className="px-5 py-3 overflow-y-auto flex-1 min-h-0">
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {state.steps.map((s) => {
              const meta = stepsMeta[s.stepId - 1];
              const isRunning = s.status === 'running';
              const rowClass = isRunning
                ? 'bg-blue-50 border-blue-200 text-blue-900 font-medium'
                : s.status === 'done'
                  ? 'bg-emerald-50/50 border-emerald-200/70 text-slate-800'
                  : s.status === 'warning'
                    ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                    : s.status === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-slate-50/60 border-slate-100 text-slate-500';
              return (
                <li
                  key={s.stepId}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${rowClass}`}
                >
                  {s.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin shrink-0" aria-hidden="true" />
                  ) : s.status === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  ) : s.status === 'warning' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                  ) : s.status === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-mono tabular-nums text-[11px] shrink-0">{s.stepId}.</span>
                  <span className="truncate">{meta?.short ?? `Step ${s.stepId}`}</span>
                </li>
              );
            })}
          </ol>

          {state.warningMessage && !hasError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{state.warningMessage}</span>
            </div>
          )}

          {state.errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-900"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{state.errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
          {state.isRunning ? (
            <button
              type="button"
              disabled={state.isCancelling}
              onClick={onCancel}
              title={state.isCancelling ? wt.autoDetectCancelling : wt.autoDetectCancel}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 cursor-pointer disabled:cursor-not-allowed"
            >
              {state.isCancelling ? wt.autoDetectCancelling : wt.autoDetectCancel}
            </button>
          ) : (
            <>
              {targetStepToOpen && !state.isComplete && (
                <button
                  type="button"
                  onClick={() => onOpenLastStep(targetStepToOpen)}
                  title={wt.autoDetectOpenLastStep(targetStepToOpen)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white cursor-pointer"
                >
                  {wt.autoDetectOpenLastStep(targetStepToOpen)}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title={wt.autoDetectClose}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 cursor-pointer"
              >
                {wt.autoDetectClose}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
