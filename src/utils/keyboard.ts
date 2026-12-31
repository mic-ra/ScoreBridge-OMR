/**
 * Returns true when a keyboard event originated from a text-entry control
 * where global shortcuts should stay inactive. Non-text `<input type="file">`
 * controls are excluded so shortcuts keep working after opening a file picker.
 */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    return (target as HTMLInputElement).type !== 'file';
  }
  return false;
}
