import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';
import { getWorkbenchStrings } from '../utils/i18n.ts';

export const DEFAULT_SIDE_PANEL_WIDTH = 360;
export const MIN_SIDE_PANEL_WIDTH = 280;
export const MAX_SIDE_PANEL_WIDTH = 760;
const STORAGE_SIDE_PANEL_WIDTH_KEY = 'scorebridge_side_panel_width_v1';

export function getMaxAllowedSidePanelWidth(): number {
  if (typeof window === 'undefined') return MAX_SIDE_PANEL_WIDTH;
  return Math.max(
    MIN_SIDE_PANEL_WIDTH,
    Math.min(MAX_SIDE_PANEL_WIDTH, Math.round(window.innerWidth * 0.65))
  );
}

export function clampSidePanelWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_SIDE_PANEL_WIDTH;
  const maxAllowed = getMaxAllowedSidePanelWidth();
  return Math.max(MIN_SIDE_PANEL_WIDTH, Math.min(maxAllowed, Math.round(width)));
}

export function useSidePanelWidth() {
  const [sidePanelWidth, setSidePanelWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SIDE_PANEL_WIDTH_KEY);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          return clampSidePanelWidth(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return clampSidePanelWidth(DEFAULT_SIDE_PANEL_WIDTH);
  });
  const [isResizingSidePanel, setIsResizingSidePanel] = useState(false);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  const persistWidth = useCallback((width: number) => {
    try {
      localStorage.setItem(STORAGE_SIDE_PANEL_WIDTH_KEY, String(width));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    const handleWindowResize = () => {
      setSidePanelWidth((prev) => clampSidePanelWidth(prev));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => {
      window.removeEventListener('resize', handleWindowResize);
      cleanupDragRef.current?.();
    };
  }, []);

  const startSidePanelResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      cleanupDragRef.current?.();

      const startX = e.clientX;
      const startWidth = sidePanelWidth;
      let latestWidth = startWidth;

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      setIsResizingSidePanel(true);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const deltaX = startX - moveEvent.clientX;
        latestWidth = clampSidePanelWidth(startWidth + deltaX);
        setSidePanelWidth(latestWidth);
      };

      const finish = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setIsResizingSidePanel(false);
        persistWidth(latestWidth);
        cleanupDragRef.current = null;
      };

      cleanupDragRef.current = finish;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [persistWidth, sidePanelWidth]
  );

  const resetSidePanelWidth = useCallback(() => {
    const reset = clampSidePanelWidth(DEFAULT_SIDE_PANEL_WIDTH);
    setSidePanelWidth(reset);
    persistWidth(reset);
  }, [persistWidth]);

  const handleSidePanelKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 32 : 16;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSidePanelWidth((prev) => {
          const next = clampSidePanelWidth(prev + step);
          persistWidth(next);
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSidePanelWidth((prev) => {
          const next = clampSidePanelWidth(prev - step);
          persistWidth(next);
          return next;
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        resetSidePanelWidth();
      }
    },
    [persistWidth, resetSidePanelWidth]
  );

  return {
    sidePanelWidth,
    isResizingSidePanel,
    startSidePanelResize,
    resetSidePanelWidth,
    handleSidePanelKeyDown,
  };
}

interface SidePanelResizeHandleProps {
  width: number;
  isResizing: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export const SidePanelResizeHandle: React.FC<SidePanelResizeHandleProps> = ({
  width,
  isResizing,
  onPointerDown,
  onDoubleClick,
  onKeyDown,
}) => {
  const uiLanguage = useUiLanguage();
  const wt = getWorkbenchStrings(uiLanguage);
  const maxAllowed = getMaxAllowedSidePanelWidth();
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={wt.resizeHandleAria}
      aria-valuemin={MIN_SIDE_PANEL_WIDTH}
      aria-valuemax={maxAllowed}
      aria-valuenow={width}
      title={wt.resizeHandleTitle}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      className={`absolute inset-y-0 left-0 w-2 z-20 cursor-col-resize select-none touch-none group focus:outline-none ${
        isResizing ? 'bg-blue-600/20' : 'hover:bg-blue-600/15'
      }`}
    >
      <div
        className={`absolute inset-y-0 left-0 w-0.5 transition-colors ${
          isResizing
            ? 'bg-blue-700'
            : 'bg-transparent group-hover:bg-blue-600 group-focus-visible:bg-blue-700'
        }`}
      />
      <div
        className={`absolute top-1/2 left-0.5 -translate-y-1/2 w-1 h-8 rounded-full transition-opacity ${
          isResizing
            ? 'bg-blue-700 opacity-100'
            : 'bg-slate-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
        }`}
      />
    </div>
  );
};
