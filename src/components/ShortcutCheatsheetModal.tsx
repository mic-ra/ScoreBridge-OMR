import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import type { UiLanguage } from '../types/omr.ts';

interface ShortcutEntry {
  keys: string;
  description: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutEntry[];
}

interface ShortcutCheatsheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: UiLanguage;
}

const GROUPS_BY_LANG: Record<UiLanguage, ShortcutGroup[]> = {
  en: [
    {
      title: 'View & Navigation',
      items: [
        { keys: 'Shift + F', description: 'Toggle fullscreen (entire app)' },
        { keys: '^', description: 'Toggle side panel' },
        { keys: 'Ctrl + 0', description: 'Fit whole page' },
        { keys: 'Ctrl + 1', description: 'Fit to width' },
        { keys: 'Ctrl + 2', description: 'Fit to height' },
        { keys: 'Ctrl + + / Ctrl + -', description: 'Zoom in / Zoom out' },
        { keys: 'Z', description: 'Zoom area box tool (auto-restores previous tool)' },
        { keys: 'M', description: 'Pan view tool' },
        { keys: 'Ctrl + ← / Ctrl + →', description: 'Back to previous step / Next step' },
        { keys: 'Pinch gesture', description: 'Trackpad or 2-finger touchscreen pinch to zoom' },
      ],
    },
    {
      title: 'Tools, History & Selection',
      items: [
        { keys: 'V', description: 'Select & move tool' },
        { keys: '+', description: 'Add tool' },
        { keys: 'D', description: 'Erase tool' },
        { keys: 'Alt + ← / Alt + →', description: 'Select previous / next element' },
        { keys: 'Ctrl + A', description: 'Select all items in active step' },
        { keys: 'Delete / Backspace', description: 'Remove selected items (disabled while typing)' },
        { keys: 'Ctrl + Z', description: 'Undo last edit' },
        { keys: 'Ctrl + Y / Ctrl + Shift + Z', description: 'Redo edit' },
        { keys: 'Shift + Drag', description: 'Marquee selection (Ctrl + Shift adds)' },
        { keys: 'Esc', description: 'Clear selection, cancel inline edit, or exit fullscreen' },
      ],
    },
    {
      title: 'Step Editing, Accidentals, Dots & Lyrics',
      items: [
        {
          keys: 'Alt + ↑ / Alt + ↓',
          description:
            'Increase / Decrease: Step 3 Barline type · Step 4 Clef type · Step 5 Key accidentals · Step 6 Time numerator · Step 7 Note pitch · Step 8 Note value · Step 10 Rest value · Step 12 Move chord to next / previous note',
        },
        {
          keys: '# / B',
          description: 'Assign ♯ sharp / ♭ flat to selected note (Steps 11 Accidental & 13 Verify)',
        },
        {
          keys: '. / ,',
          description:
            'Increase / decrease augmentation dots on selected note or rest (Steps 8, 9, 10 & 13 Verify)',
        },
        {
          keys: 'Alt + Drag',
          description: 'Move a single barline without linked accolade barlines (Step 3)',
        },
        { keys: 'F2', description: 'Edit selected chord inline (Step 12 Chords & Step 13 Verify)' },
        { keys: 'Enter', description: 'Confirm inline chord symbol or lyric syllable edit' },
        {
          keys: '-',
          description: 'Hyphenate syllable and jump to next note (Step 14 inline lyric cell)',
        },
        { keys: 'Ctrl + Enter', description: 'Apply edited verse text onto note slots (Step 14)' },
        {
          keys: '← / → / Home',
          description: 'Resize or reset right side panel when divider is focused',
        },
      ],
    },
  ],
  de: [
    {
      title: 'Ansicht & Navigation',
      items: [
        { keys: 'Umschalt + F', description: 'Vollbild umschalten (gesamte App)' },
        { keys: '^', description: 'Seitenleiste ein-/ausklappen' },
        { keys: 'Strg + 0', description: 'Ganze Seite einpassen' },
        { keys: 'Strg + 1', description: 'Auf Seitenbreite anpassen' },
        { keys: 'Strg + 2', description: 'Auf Seitenhöhe anpassen' },
        { keys: 'Strg + + / Strg + -', description: 'Vergrößern / Verkleinern' },
        { keys: 'Z', description: 'Bereich zoomen (wechselt danach automatisch zurück)' },
        { keys: 'M', description: 'Bildausschnitt verschieben (Pan)' },
        { keys: 'Strg + ← / Strg + →', description: 'Zurück zum vorherigen / Weiter zum nächsten Schritt' },
        { keys: 'Pinch-Geste', description: 'Trackpad- oder 2-Finger-Touchscreen-Zoom' },
      ],
    },
    {
      title: 'Werkzeuge, Verlauf & Auswahl',
      items: [
        { keys: 'V', description: 'Auswählen & Verschieben' },
        { keys: '+', description: 'Hinzufügen-Werkzeug (+)' },
        { keys: 'D', description: 'Radierer / Löschen-Werkzeug' },
        { keys: 'Alt + ← / Alt + →', description: 'Vorheriges / Nächstes Element wählen' },
        { keys: 'Strg + A', description: 'Alle Elemente des aktuellen Schritts auswählen' },
        { keys: 'Entf / Rücktaste', description: 'Auswahl entfernen (nicht in Textfeldern)' },
        { keys: 'Strg + Z', description: 'Letzte Bearbeitung rückgängig machen' },
        { keys: 'Strg + Y / Strg + Umschalt + Z', description: 'Bearbeitung wiederholen' },
        { keys: 'Umschalt + Ziehen', description: 'Rahmen-Auswahl (Strg + Umschalt ergänzt)' },
        { keys: 'Esc', description: 'Auswahl aufheben, Eingabe abbrechen oder Vollbild beenden' },
      ],
    },
    {
      title: 'Schritt-Bearbeitung, Vorzeichen, Punkte & Liedtext',
      items: [
        {
          keys: 'Alt + ↑ / Alt + ↓',
          description:
            'Erhöhen / Verringern: Schritt 3 Taktstrich-Typ · Schritt 4 Schlüssel · Schritt 5 Tonart-Vorzeichen · Schritt 6 Taktzähler · Schritt 7 Tonhöhe · Schritt 8 Notenwert · Schritt 10 Pausenwert · Schritt 12 Akkord zur nächsten / vorherigen Note verschieben',
        },
        {
          keys: '# / B',
          description:
            'Ausgewählter Note ♯ (Kreuz) / ♭ (b) zuweisen (Schritte 11 Vorzeichen & 13 Kontrolle)',
        },
        {
          keys: '. / ,',
          description:
            'Punktierung ausgewählter Note oder Pause erhöhen / verringern (Schritte 8, 9, 10 & 13)',
        },
        {
          keys: 'Alt + Ziehen',
          description: 'Einzelnen Taktstrich ohne Akkoladen-Kopplung verschieben (Schritt 3)',
        },
        { keys: 'F2', description: 'Ausgewählten Akkord inline bearbeiten (Schritt 12 & 13)' },
        { keys: 'Enter', description: 'Inline-Bearbeitung von Akkord oder Silbe bestätigen' },
        {
          keys: '-',
          description: 'Silbentrennung setzen und zur nächsten Note springen (Schritt 14)',
        },
        { keys: 'Strg + Enter', description: 'Strophentext 1:1 auf Noten-Slots anwenden (Schritt 14)' },
        {
          keys: '← / → / Pos1',
          description: 'Breite der rechten Seitenleiste anpassen oder zurücksetzen (Fokus auf Trennlinie)',
        },
      ],
    },
  ],
};

export const ShortcutCheatsheetModal: React.FC<ShortcutCheatsheetModalProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  const isEn = language === 'en';
  const groups = GROUPS_BY_LANG[isEn ? 'en' : 'de'];

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const titleText = isEn ? 'Keyboard Shortcuts Cheatsheet' : 'Tastaturkürzel-Übersicht';
  const subtitleText = isEn
    ? 'All workflow, navigation, and step-editing shortcuts at a glance.'
    : 'Alle Kürzel für Navigation, Werkzeuge und schrittweise Notenbearbeitung auf einen Blick.';
  const closeLabel = isEn ? 'Close' : 'Schließen';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-cheatsheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 inline-flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="shortcut-cheatsheet-title"
                className="text-sm font-semibold text-slate-900"
              >
                {titleText}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{subtitleText}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={`${closeLabel} (Esc)`}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
          {groups.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-800 pb-1 border-b border-slate-200">
                {group.title}
              </h3>
              <div className="divide-y divide-slate-100">
                {group.items.map((entry) => (
                  <div
                    key={`${group.title}-${entry.keys}`}
                    className="py-2 flex items-start justify-between gap-4 text-xs"
                  >
                    <span className="text-slate-700 leading-relaxed">{entry.description}</span>
                    <kbd className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-900 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                      {entry.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            title={`${closeLabel} (Esc)`}
            className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
          >
            {closeLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
