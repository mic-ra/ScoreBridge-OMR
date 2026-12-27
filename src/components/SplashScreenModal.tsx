import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, X } from 'lucide-react';
import {
  SPLASH_STAGES,
  buildElectronSplashHtml,
  formatSplashVersionLabel,
} from '../shared/splashScreen.ts';

interface SplashScreenModalProps {
  open: boolean;
  version: string;
  onClose: () => void;
}

export function SplashScreenModal({ open, version, onClose }: SplashScreenModalProps) {
  const [isPortable, setIsPortable] = useState(true);
  const [stageIndex, setStageIndex] = useState(0);
  const [autoCycle, setAutoCycle] = useState(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const splashHtml = useMemo(
    () => buildElectronSplashHtml({ version, isPortable, holdPreview: false }),
    [version, isPortable]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !autoCycle) return;
    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev + 1) % SPLASH_STAGES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [open, autoCycle]);

  const postStageToFrame = (idx: number) => {
    const stage = SPLASH_STAGES[idx] ?? SPLASH_STAGES[0];
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'splash:update', percent: stage.percent, label: stage.label },
      '*'
    );
  };

  useEffect(() => {
    if (!open) return;
    postStageToFrame(stageIndex);
  }, [open, stageIndex, splashHtml]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Splash Screen Preview"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl p-5 max-w-full flex flex-col items-center gap-4">
        <div className="w-full flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Desktop Splash Screen Preview
            </h2>
            <p className="text-xs text-slate-400">
              {formatSplashVersionLabel(version, isPortable)} · Electron startup window (480 × 240)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close splash preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <iframe
          ref={iframeRef}
          title="ScoreBridge OMR Splash Screen Preview"
          srcDoc={splashHtml}
          sandbox="allow-scripts"
          onLoad={() => postStageToFrame(stageIndex)}
          className="w-[480px] h-[240px] max-w-full border-0 rounded-xl shadow-2xl overflow-hidden block bg-[#060a1f]"
        />

        <div className="w-full flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-800 border border-slate-700">
            <button
              type="button"
              onClick={() => setIsPortable(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                !isPortable
                  ? 'bg-slate-950 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Installed
            </button>
            <button
              type="button"
              onClick={() => setIsPortable(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                isPortable
                  ? 'bg-slate-950 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Portable
            </button>
          </div>

          <div className="flex items-center gap-1">
            {SPLASH_STAGES.map((stage, idx) => (
              <button
                key={stage.percent}
                type="button"
                onClick={() => {
                  setAutoCycle(false);
                  setStageIndex(idx);
                }}
                className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                  stageIndex === idx
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {stage.percent}%
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAutoCycle((prev) => !prev)}
              className={`ml-1 px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                autoCycle
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
              title={autoCycle ? 'Pause automatic stage progression' : 'Auto-play loading stages'}
            >
              {autoCycle ? (
                <Pause className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Play className="w-3 h-3" aria-hidden="true" />
              )}
              <span>Auto</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
