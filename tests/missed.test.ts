// Unit tests for the missed-part hint: which side it names and when it stays silent.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { useLessonRunner } from '../src/modes/useLessonRunner';
import { toScreenOffset } from '../src/scoring/drift';
import { missedHint, missedSegments, shownHint } from '../src/scoring/missed';
import { Stage } from '../src/ui/Stage';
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
// First and last x of each marked stretch on the level guide; ink reaches 24 px past its end (1.5 x the default tolerance).
it('marks each missed stretch', () => {
  // Reduces each missed stretch to its [first x, last x], so the cases below compare plain number pairs.
  const spans = (ink: { x: number; y: number }[]) => missedSegments(ink, [guide]).map((s) => [s[0].x, s[s.length - 1].x]);
  expect(spans(guide)).toEqual([]);
  expect(spans([])).toEqual([]);
  expect(spans(line(0, 148))).toEqual([[176, 300]]);
  expect(spans([...line(0, 100), ...line(200, 300)])).toEqual([[128, 172]]);
  expect(spans(line(72, 228))).toEqual([[0, 44], [256, 300]]);
  // 28 px are left out, which is below the 15 % the hint needs.
  expect(spans(line(0, 248))).toEqual([]);
});
// Two halves that touch stay two stretches; a closed square with a gap across its start point gives one.
it('respects subpaths and closed shapes', () => {
  expect(missedSegments([{ x: 900, y: 900 }], [line(0, 148), line(148, 300)])).toHaveLength(2);
  const side = line(0, 100).map((p) => p.x);
  const square = [...side.map((x) => ({ x, y: 0 })), ...side.map((y) => ({ x: 100, y })), ...side.map((d) => ({ x: 100 - d, y: 100 })), ...side.map((d) => ({ x: 0, y: 100 - d }))];
  const [gap, ...rest] = missedSegments(square.filter((p) => p.x + p.y > 80), [square]);
  expect(rest).toEqual([]);
  expect([gap[0].x, gap[gap.length - 1].y]).toEqual([0, 0]);
});
// The square ends 0.5 px off its start, and one ink dot reaches that end but not the start: the ends must not be joined.
it('does not join a closed shape whose last sample is traced', () => {
  const side = line(0, 100).map((p) => p.x);
  const square = [...side.map((x) => ({ x, y: 0 })), ...side.map((y) => ({ x: 100, y })), ...side.map((d) => ({ x: 100 - d, y: 100 })), ...side.slice(0, -1).map((d) => ({ x: 0, y: 100 - d })), { x: 0, y: 0.5 }];
  // The dot and the inked bottom side leave a long gap from the start and a short, separate one on the left side.
  const [gap, ...rest] = missedSegments([{ x: 0, y: 24.3 }, ...side.map((x) => ({ x, y: 100 }))], [square]);
  expect(rest).toEqual([]);
  expect(gap[0]).toEqual({ x: 0, y: 0 });
});
// The stored stretch must appear with the score and go away when drawing resumes or the step is retried.
it.each(['onDrawing', 'retryStep'] as const)('clears the stored stretches on %s', (clear) => {
  // Stub engine whose only stroke stops at x = 200, so scoring always finds one missed stretch at the right end.
  const engine = () => ({ screenTransform: () => ({ rot: 0, flip: false }), reset() {}, canUndo: () => false, nextStrokeId: () => 0, strokesSince: () => [{ points: line(0, 200) }] }) as any;
  const counts: (number | undefined)[] = [];
  // Each render pass takes one action, as in hintAfterStroke: start, score, clear, read.
  const Probe = () => {
    const h = useLessonRunner({ engine, progress: {} as any, setProgress() {}, autoAdvance: false, setGuides() {} });
    counts.push(h.run.current?.segments.length);
    [() => h.start({ id: 't', steps: [{ path: '' }] } as any), h.onStroke, h[clear]][counts.length - 1]?.();
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  expect(counts).toEqual([undefined, undefined, 1, clear === 'onDrawing' ? 0 : undefined]);
});
// `guidesHidden` is the one flag behind both G and a held V.
it('draws the stretches only while guides are shown', () => {
  const props = { brush: { tool: 'liner', size: 4, color: '#e4e4e7' }, guides: { active: 'M0 0L9 9', done: [] }, missed: [line(0, 8)], view: { zoom: 1, ox: 0, oy: 0 }, rotation: 0, perspective: { vps: [{ x: 0, y: 0 }], count: 1 } };
  // Renders the real Stage to markup with only `guidesHidden` changing, so any difference comes from that flag.
  const html = (guidesHidden: boolean) => renderToStaticMarkup(createElement(Stage, { ...props, guidesHidden } as any));
  expect(html(false)).toContain('<polyline points="0,100 4,100 8,100"');
  expect(html(true)).not.toContain('<polyline');
});
