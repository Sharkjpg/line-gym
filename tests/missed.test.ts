// Unit tests for the missed-part hint: which side it names and when it stays silent.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useLessonRunner } from '../src/modes/useLessonRunner';
import { missedHint, shownHint } from '../src/scoring/missed';
// Node has no SVG DOM, so every step path samples to one level 300 px guide.
vi.mock('../src/scoring/path', async (load) => ({ ...(await load<object>()), sampleSvgPathDom: () => [line(0, 300)] }));

/** Points 4 px apart on a level line from x = `from` to x = `to`. */
const line = (from: number, to: number) => Array.from({ length: (to - from) / 4 + 1 }, (_, i) => ({ x: from + i * 4, y: 100 }));
const guide = line(0, 300);
// Ink stops early: a level guide leaves its right end untraced, a diagonal one its lower right.
it('names the side that was left out', () => {
  expect(missedHint(line(0, 200), guide)).toBe('You left out part of the guide on the right');
  const diagonal = guide.map((p) => ({ x: p.x, y: p.x }));
  expect(missedHint(diagonal.slice(0, 50), diagonal)).toBe('You left out part of the guide at the lower right');
});
// Full trace, balanced gaps and no ink at all must each stay silent.
it('stays silent without a side to name', () => {
  expect(missedHint(guide, guide)).toBeNull();
  expect(missedHint(line(72, 228), guide)).toBeNull();
  expect(missedHint([], guide)).toBeNull();
});
/** Runs the real hook through one stroke (ink stops at x = 200, `dy` px below the guide) and returns the shown hint. */
function hintAfterStroke(dy: number, upright: boolean) {
  const stroke = { points: line(0, 200).map((p) => ({ x: p.x, y: p.y + dy })) };
  // Stub engine with a plain view, reset, stroke id and stroke lookup, so every lookup returns the one stroke built above.
  const engine = () => ({ screenTransform: () => ({ rot: 0, flip: false }), reset() {}, nextStrokeId: () => 0, strokesSince: () => [stroke] }) as any;
  let shown: string | null = null;
  // Server rendering re-runs a component after a render-time update: first pass starts, second scores, third reads.
  const Probe = () => {
    const h = useLessonRunner({ engine, progress: {} as any, setProgress() {}, autoAdvance: false, setGuides() {} });
    if (!h.run.lesson) h.start({ id: 't', steps: [{ path: '' }] } as any);
    else if (!h.run.current) h.onStroke();
    shown = shownHint(h.run.current, upright);
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return shown;
}
// Covers the fallback, drift priority, and the turned-view switch for rotation and flipping.
it('picks and hides the step hint in evaluate', () => {
  expect(hintAfterStroke(0, true)).toBe('You left out part of the guide on the right');
  expect(hintAfterStroke(8, true)).toBe('Your line sits about 8 px too low');
  expect(hintAfterStroke(0, false)).toBeNull();
});
