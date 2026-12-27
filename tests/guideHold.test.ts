// Exercise the lesson shortcut with native events without needing a browser canvas.
import { expect, it, vi } from 'vitest';
import { bindGuideHold, bindVHold, stageGuidesHidden, stageRefVisible } from '../src/modes/guideHold';

// Give each test its own window substitute and dispatch keyboard events through the real listeners.
function setup(mode = 'lessons') {
  const target = new EventTarget() as Window;
  const setHeld = vi.fn<(held: boolean) => void>();
  const end = bindGuideHold(target, mode, setHeld);
  // Node provides Event but lacks KeyboardEvent, so supply the fields used by the shortcut.
  const key = (type: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(Object.assign(new Event(type), { key: 'v' }, init));
  return { target, setHeld, end, key };
}

// A release with Shift still clears the mask without changing G.
it.each([true, false])('restores the previous hidden state (%s) after release', (hidden) => {
  const { key, setHeld } = setup();
  key('keydown');
  key('keyup', { key: 'V', shiftKey: true });
  // Check the actual stage visibility on press and release for both toggle settings.
  expect(setHeld.mock.calls.map(([held]) => stageGuidesHidden(hidden, held, 'lessons', true))).toEqual([true, hidden]);
});

// A lost keyup must never leave guides hidden or allow repeats to revive the hold.
it('clears on blur and removes listeners when the lesson ends', () => {
  const { target, key, setHeld, end } = setup();
  key('keydown');
  target.dispatchEvent(new Event('blur'));
  key('keydown', { repeat: true });
  key('keydown');
  end?.();
  expect(stageGuidesHidden(false, true, 'lessons', false)).toBe(false);
  key('keydown');
  expect(setHeld.mock.calls).toEqual([[true], [false], [true], [false]]);
});

// In other modes even keyup should leave the stage alone.
it.each(['drills', 'free', 'library'])('ignores V in %s', (mode) => {
  const { key, setHeld } = setup(mode);
  expect(stageGuidesHidden(false, true, mode, true)).toBe(false);
  key('keydown');
  key('keyup');
  expect(setHeld).not.toHaveBeenCalled();
});

// Ignore editor input and chords reserved for other commands.
it('ignores editable targets and modified keydowns', () => {
  const { target, key, setHeld } = setup();
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) key('keydown', { [modifier]: true });
  Object.assign(target, { isContentEditable: true });
  key('keydown');
  expect(setHeld).not.toHaveBeenCalled();
});

// Drive the reference mask through real press, release and blur events.
it.each([true, false])('hides a traced reference only during the hold (visible: %s)', (visible) => {
  const { target, key } = setup('library');
  // setup binds nothing outside lessons, so bind the reference hold on the same target.
  let held = false;
  const end = bindVHold(target, (h) => (held = h));
  // Read the reference visibility on the stage under the drawing (not the split pane) with the latest hold state.
  const shown = () => stageRefVisible(visible, held, false);
  key('keydown');
  expect(shown()).toBe(false);
  // The split pane is not under the drawing, so it keeps the chosen visibility.
  expect(stageRefVisible(visible, held, true)).toBe(visible);
  key('keyup');
  expect(shown()).toBe(visible);
  // A blur, then cleanup (mode or reference change), must each end a fresh hold.
  for (const stop of [() => target.dispatchEvent(new Event('blur')), () => end()]) {
    key('keydown');
    stop();
    expect(shown()).toBe(visible);
  }
});
