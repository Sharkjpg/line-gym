// Unit tests for the missed-part hint: which side it names and when it stays silent.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useLessonRunner } from '../src/modes/useLessonRunner';
import { toScreenOffset } from '../src/scoring/drift';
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
// The guide's right end is left out in every case; only the way the paper is shown changes.
it('names the side as seen on a turned canvas', () => {
  // Hint for the same right-end gap under a given view: `rot` is the turn in radians, `flip` mirrors the paper.
  const at = (rot: number, flip: boolean) => missedHint(line(0, 200), guide, undefined, { rot, flip });
  expect(at(0, false)).toBe('You left out part of the guide on the right');
  expect(at(0, true)).toBe('You left out part of the guide on the left');
  expect(at(Math.PI / 2, false)).toBe('You left out part of the guide at the bottom');
  expect(at(Math.PI, false)).toBe('You left out part of the guide on the left');
  // Flip plus 90°: the drift hint's transform says where the page's right-hand direction ends up.
  const right = toScreenOffset(1, 0, { rot: Math.PI / 2, flip: true });
  expect(right.dy).toBeCloseTo(-1);
  expect(at(Math.PI / 2, true)).toBe(`You left out part of the guide at the ${right.dy < 0 ? 'top' : 'bottom'}`);
});
/** Runs the real hook through one stroke (ink stops at x = 200, `dy` px below the guide) and returns the shown hint. */
function hintAfterStroke(dy: number, flip = false) {
  const stroke = { points: line(0, 200).map((p) => ({ x: p.x, y: p.y + dy })) };
  // The view at scoring time: unrotated, mirrored when `flip`. Probe turns it afterwards.
  const view = { rot: 0, flip };
  // Stub engine with that view, reset, stroke id and stroke lookup, so every lookup returns the one stroke built above.
  const engine = () => ({ screenTransform: () => view, reset() {}, nextStrokeId: () => 0, strokesSince: () => [stroke] }) as any;
  let shown: string | null = null;
  // Server rendering re-runs a component after a render-time update: first pass starts, second scores, third reads.
  const Probe = () => {
    const h = useLessonRunner({ engine, progress: {} as any, setProgress() {}, autoAdvance: false, setGuides() {} });
    if (!h.run.lesson) h.start({ id: 't', steps: [{ path: '' }] } as any);
    else if (!h.run.current) {
      h.onStroke();
      // Turn the paper upside down once scored: the third pass must still show the hint from scoring time.
      view.rot = Math.PI;
    }
    shown = shownHint(h.run.current);
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return shown;
}
// Covers the fallback, drift priority, that the hook passes the view on, and that a later turn changes no hint.
it('picks the step hint in evaluate', () => {
  expect(hintAfterStroke(0)).toBe('You left out part of the guide on the right');
  expect(hintAfterStroke(8)).toBe('Your line sits about 8 px too low');
  expect(hintAfterStroke(0, true)).toBe('You left out part of the guide on the left');
});
