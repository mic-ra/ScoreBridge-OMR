import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { UiLanguage } from '../types/omr.ts';

interface LanguageFlagDropdownProps {
  value: UiLanguage;
  onChange: (lang: UiLanguage) => void;
  englishLabel: string;
  germanLabel: string;
  defaultBadge: string;
  ariaLabel: string;
}

const UkFlagSvg: React.FC<{ className?: string }> = ({ className = 'w-5 h-3.5' }) => (
  <svg viewBox="0 0 60 36" className={`${className} rounded-[2px] border border-slate-200 shrink-0`} aria-hidden="true">
    <rect width="60" height="36" fill="#012169" />
    <path d="M0,0 L60,36 M60,0 L0,36" stroke="#FFFFFF" strokeWidth="7" />
    <path d="M0,0 L60,36 M60,0 L0,36" stroke="#C8102E" strokeWidth="4" />
    <path d="M30,0 V36 M0,18 H60" stroke="#FFFFFF" strokeWidth="12" />
    <path d="M30,0 V36 M0,18 H60" stroke="#C8102E" strokeWidth="7" />
  </svg>
);

const DeFlagSvg: React.FC<{ className?: string }> = ({ className = 'w-5 h-3.5' }) => (
  <svg viewBox="0 0 60 36" className={`${className} rounded-[2px] border border-slate-200 shrink-0`} aria-hidden="true">
    <rect width="60" height="12" y="0" fill="#111111" />
    <rect width="60" height="12" y="12" fill="#DD0000" />
    <rect width="60" height="12" y="24" fill="#FFCE00" />
  </svg>
);

export const LanguageFlagDropdown: React.FC<LanguageFlagDropdownProps> = ({
  value,
  onChange,
  englishLabel,
  germanLabel,
  defaultBadge,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const options: Array<{
    id: UiLanguage;
    label: string;
    isDefault: boolean;
    flag: React.ReactNode;
  }> = [
    { id: 'en', label: englishLabel, isDefault: true, flag: <UkFlagSvg /> },
    { id: 'de', label: germanLabel, isDefault: false, flag: <DeFlagSvg /> },
  ];

  const selected = options.find((o) => o.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected.flag}
          <span className="font-medium truncate">{selected.label}</span>
          {selected.isDefault && (
            <span className="text-[10px] text-slate-500 shrink-0">({defaultBadge})</span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 transition-transform shrink-0 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-50"
        >
          {options.map((opt) => {
            const active = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={active}
                title={opt.label}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-800 font-medium'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.flag}
                  <span className="truncate">{opt.label}</span>
                  {opt.isDefault && (
                    <span className="text-[10px] text-slate-500 shrink-0">({defaultBadge})</span>
                  )}
                </span>
                {active && (
                  <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
