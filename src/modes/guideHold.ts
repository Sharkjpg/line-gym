// Manage the temporary lesson guide shortcut independently of the persistent G toggle.

/** Bind V only during a lesson so warmup guides never inherit a hold. */
export function bindGuideHold(target: Window, mode: string, setHeld: (held: boolean) => void) {
  if (mode !== 'lessons') return;
  return bindVHold(target, setHeld);
}

/** Report a hold of V until release, blur or cleanup; the caller decides what it hides and when to bind. */
export function bindVHold(target: Window, setHeld: (held: boolean) => void) {
  // Only a fresh, unmodified V can start a hold, even after returning from blur.
  const down = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'v' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    // Leave editing and form controls to the browser.
    const el = e.target as HTMLElement | null;
    if (el?.isContentEditable || el?.matches?.('input, textarea, select')) return;
    setHeld(true);
  };
  // Restore the chosen visibility even if focus or modifiers changed during the hold.
  const release = () => setHeld(false);
  // End the hold only when V is released so other key releases leave the hold active.
  const up = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() === 'v') release();
  };

  // Focus loss can swallow keyup, so it also ends a hold.
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', release);
  // Ending or replacing the binding must clear the hold before anything else is shown.
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', release);
    release();
  };
}

/** Keep G authoritative after release and ignore stale holds while effect cleanup is pending. */
export function stageGuidesHidden(hidden: boolean, held: boolean, mode: string, active: boolean) {
  return hidden || (mode === 'lessons' && active && held);
}

/** A V hold masks only a reference under the drawing, not the split pane; a hidden memory study masks both. */
export function stageRefVisible(visible: boolean, held: boolean, split: boolean, study: 'off' | 'looking' | 'hidden' = 'off') {
  // A memory study overrides the H setting without changing it: forced on while looking, off while hidden.
  return study !== 'hidden' && (visible || study === 'looking') && (split || !held);
}
