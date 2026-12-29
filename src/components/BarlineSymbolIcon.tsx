import React from 'react';
import type { BarlineKind } from '../types/omr.ts';

interface BarlineSymbolIconProps {
  kind: BarlineKind;
  className?: string;
}

/**
 * Renders the standard engraved musical barline symbol on a subtle 5-line staff.
 * All five symbols are centered horizontally inside the viewBox for clean icon-bar alignment.
 */
export const BarlineSymbolIcon: React.FC<BarlineSymbolIconProps> = ({
  kind,
  className = 'w-7 h-5',
}) => {
  const staffYs = [5, 8.5, 12, 15.5, 19];
  const yTop = staffYs[0];
  const yHeight = staffYs[staffYs.length - 1] - yTop;
  const dotY1 = (staffYs[1] + staffYs[2]) / 2;
  const dotY2 = (staffYs[2] + staffYs[3]) / 2;

  return (
    <svg
      viewBox="0 0 32 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Subtle 5-line reference staff */}
      {staffYs.map((y) => (
        <line
          key={y}
          x1="2"
          y1={y}
          x2="30"
          y2={y}
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="0.9"
        />
      ))}

      {kind === 'single' && (
        <rect x="15.25" y={yTop} width="1.5" height={yHeight} fill="currentColor" />
      )}

      {kind === 'double' && (
        <>
          <rect x="13" y={yTop} width="1.5" height={yHeight} fill="currentColor" />
          <rect x="17.5" y={yTop} width="1.5" height={yHeight} fill="currentColor" />
        </>
      )}

      {kind === 'final' && (
        <>
          <rect x="12.5" y={yTop} width="1.3" height={yHeight} fill="currentColor" />
          <rect x="16.2" y={yTop} width="3.8" height={yHeight} fill="currentColor" />
        </>
      )}

      {kind === 'repeat-start' && (
        <>
          <rect x="10.2" y={yTop} width="3.8" height={yHeight} fill="currentColor" />
          <rect x="16.2" y={yTop} width="1.3" height={yHeight} fill="currentColor" />
          <circle cx="20.6" cy={dotY1} r="1.45" fill="currentColor" />
          <circle cx="20.6" cy={dotY2} r="1.45" fill="currentColor" />
        </>
      )}

      {kind === 'repeat-end' && (
        <>
          <circle cx="11.4" cy={dotY1} r="1.45" fill="currentColor" />
          <circle cx="11.4" cy={dotY2} r="1.45" fill="currentColor" />
          <rect x="14.5" y={yTop} width="1.3" height={yHeight} fill="currentColor" />
          <rect x="18" y={yTop} width="3.8" height={yHeight} fill="currentColor" />
        </>
      )}
    </svg>
  );
};
