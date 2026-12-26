// Unit tests for the missed-part hint: which side it names and when it stays silent.
import { expect, it } from 'vitest';
import { missedHint } from '../src/scoring/missed';

/** Points 4 px apart on a level line from x = `from` to x = `to`. */
const line = (from: number, to: number) => Array.from({ length: (to - from) / 4 + 1 }, (_, i) => ({ x: from + i * 4, y: 100 }));
const guide = line(0, 300);
// Ink stops two thirds along, which leaves the right end untraced.
it('names the side that was left out', () => {
  expect(missedHint(line(0, 200), guide)).toBe('You left out part of the guide on the right');
});
// A diagonal guide has size on both axes, so an untraced far end names both.
it('combines both axes', () => {
  const diagonal = guide.map((p) => ({ x: p.x, y: p.x }));
  expect(missedHint(diagonal.slice(0, 50), diagonal)).toBe('You left out part of the guide at the lower right');
});
// Full trace, balanced gaps and no ink at all must each stay silent.
it('stays silent without a side to name', () => {
  expect(missedHint(guide, guide)).toBeNull();
  expect(missedHint(line(72, 228), guide)).toBeNull();
  expect(missedHint([], guide)).toBeNull();
});
