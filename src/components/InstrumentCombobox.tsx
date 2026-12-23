import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import {
  filterInstrumentAbbreviations,
  filterInstruments,
  INSTRUMENT_CATEGORIES,
  type InstrumentCategory,
} from '../data/instruments.ts';

interface ComboEntry {
  value: string;
  secondary?: string;
  category: InstrumentCategory;
  isGrandStaff?: boolean;
}

export interface InstrumentComboboxProps {
  id?: string;
  mode?: 'name' | 'abbreviation';
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  ariaLabel?: string;
  className?: string;
}

export const InstrumentCombobox: React.FC<InstrumentComboboxProps> = ({
  id,
  mode = 'name',
  value,
  onChange,
  placeholder,
  disabled = false,
  maxLength,
  ariaLabel,
  className = '',
}) => {
  const isAbbrMode = mode === 'abbreviation';
  const resolvedPlaceholder =
    placeholder ??
    (isAbbrMode ? 'Abkürzung wählen oder eingeben…' : 'Instrument wählen oder eingeben…');

  const autoId = useId();
  const inputId = id ?? `instrument-${mode}-combo-${autoId}`;
  const listboxId = `${inputId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const effectiveFilter = query !== null ? query : '';
  const filteredEntries = useMemo<ComboEntry[]>(() => {
    if (isAbbrMode) {
      return filterInstrumentAbbreviations(effectiveFilter).map((opt) => ({
        value: opt.abbreviation,
        secondary: opt.names.join(' / '),
        category: opt.category,
        isGrandStaff: opt.isGrandStaff,
      }));
    }
    return filterInstruments(effectiveFilter).map((opt) => ({
      value: opt.name,
      secondary: opt.abbreviation,
      category: opt.category,
      isGrandStaff: opt.isGrandStaff,
    }));
  }, [effectiveFilter, isAbbrMode]);

  const groupedOptions = useMemo(() => {
    const map = new Map<InstrumentCategory, ComboEntry[]>();
    for (const opt of filteredEntries) {
      const list = map.get(opt.category);
      if (list) list.push(opt);
      else map.set(opt.category, [opt]);
    }
    return INSTRUMENT_CATEGORIES.filter((cat) => map.has(cat)).map((cat) => ({
      category: cat,
      items: map.get(cat)!,
    }));
  }, [filteredEntries]);

  // Flat list matching rendered order for keyboard navigation
  const flatOptions = useMemo(
    () => groupedOptions.flatMap((g) => g.items),
    [groupedOptions]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery(null);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-idx="${highlightedIndex}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, highlightedIndex]);

  const openList = (filterText: string | null) => {
    if (disabled) return;
    setIsOpen(true);
    setQuery(filterText);
    const list = isAbbrMode
      ? filterInstrumentAbbreviations(filterText ?? '').map((o) => o.abbreviation)
      : filterInstruments(filterText ?? '').map((o) => o.name);
    const matchingIdx = list.findIndex(
      (entryVal) => entryVal.toLowerCase() === value.trim().toLowerCase()
    );
    setHighlightedIndex(matchingIdx >= 0 ? matchingIdx : 0);
  };

  const selectOption = (selectedValue: string) => {
    onChange(selectedValue);
    setIsOpen(false);
    setQuery(null);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openList(value);
        return;
      }
      setHighlightedIndex((prev) =>
        flatOptions.length === 0 ? -1 : prev < flatOptions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openList(value);
        return;
      }
      setHighlightedIndex((prev) =>
        flatOptions.length === 0 ? -1 : prev > 0 ? prev - 1 : flatOptions.length - 1
      );
    } else if (e.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && flatOptions[highlightedIndex]) {
        e.preventDefault();
        selectOption(flatOptions[highlightedIndex].value);
      } else if (isOpen) {
        setIsOpen(false);
        setQuery(null);
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        setQuery(null);
        setHighlightedIndex(-1);
      }
    }
  };

  let runningIndex = 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          maxLength={maxLength}
          disabled={disabled}
          value={value}
          placeholder={resolvedPlaceholder}
          autoComplete="off"
          onFocus={() => {
            if (!isOpen) openList('');
          }}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setIsOpen(true);
            setQuery(next);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className="w-full bg-white border border-slate-300 rounded px-2 py-1 pr-12 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
        />

        <div className="absolute right-0.5 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              title="Eingabe leeren"
              aria-label={isAbbrMode ? 'Abkürzung leeren' : 'Instrumentenname leeren'}
              onMouseDown={(e) => {
                e.preventDefault();
                onChange('');
                setQuery('');
                setHighlightedIndex(0);
                setIsOpen(true);
                inputRef.current?.focus();
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label={
              isAbbrMode
                ? isOpen
                  ? 'Abkürzungsliste schließen'
                  : 'Abkürzungsliste öffnen'
                : isOpen
                  ? 'Instrumentenliste schließen'
                  : 'Instrumentenliste öffnen'
            }
            onMouseDown={(e) => {
              e.preventDefault();
              if (disabled) return;
              if (isOpen) {
                setIsOpen(false);
                setQuery(null);
                setHighlightedIndex(-1);
              } else {
                openList('');
                inputRef.current?.focus();
              }
            }}
            className="p-0.5 text-slate-500 hover:text-slate-800 rounded cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {isOpen && !disabled && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="absolute z-40 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-300 rounded-md shadow-lg py-1 text-xs"
        >
          {groupedOptions.length === 0 ? (
            <li className="px-2.5 py-2 text-slate-500">
              {value.trim()
                ? isAbbrMode
                  ? `Eigene Abkürzung „${value.trim()}“ übernehmen`
                  : `Eigene Bezeichnung „${value.trim()}“ übernehmen`
                : isAbbrMode
                  ? 'Keine passende Abkürzung gefunden.'
                  : 'Kein passendes Instrument gefunden.'}
            </li>
          ) : (
            groupedOptions.map((group) => (
              <li key={group.category} role="presentation">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 bg-slate-50/90 sticky top-0">
                  {group.category}
                </div>
                <ul role="group" aria-label={group.category}>
                  {group.items.map((opt) => {
                    const idx = runningIndex++;
                    const isHighlighted = idx === highlightedIndex;
                    const isSelected = opt.value.toLowerCase() === value.trim().toLowerCase();
                    return (
                      <li
                        key={`${group.category}-${opt.value}`}
                        data-idx={idx}
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectOption(opt.value);
                        }}
                        className={`px-2.5 py-1.5 cursor-pointer flex items-center justify-between gap-2 ${
                          isHighlighted
                            ? 'bg-blue-50 text-blue-900'
                            : isSelected
                              ? 'bg-slate-100 text-slate-900 font-medium'
                              : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`truncate ${isAbbrMode ? 'font-semibold font-mono text-[11px] shrink-0' : ''}`}
                          >
                            {opt.value}
                          </span>
                          {opt.secondary && (
                            <span
                              className={`truncate text-[10px] ${isHighlighted ? 'text-blue-700/80' : 'text-slate-400'}`}
                            >
                              {opt.secondary}
                            </span>
                          )}
                        </div>
                        {opt.isGrandStaff && (
                          <span className="text-[10px] text-slate-400 shrink-0">{'{'}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};
