// Unit tests for the drift hint: each direction, both thresholds, and the cases that must stay silent.
import { expect, it } from 'vitest';
import { driftHint } from '../src/scoring/drift';
import type { Point } from '../src/scoring/path';

/** 50 points, 6 px apart, along a level line; `off(i)` moves point i down. */
const level = (off: (i: number) => number): Point[] => Array.from({ length: 50 }, (_, i) => ({ x: 100 + i * 6, y: 500 + off(i) }));
/** Swaps x and y, so the line runs down the canvas and `off(i)` moves point i right. */
const upright = (off: (i: number) => number): Point[] => level(off).map((p) => ({ x: p.y, y: p.x }));
/** Hint for level ink against a straight level guide. */
const hint = (off: (i: number) => number) => driftHint(level(off), level(() => 0));
// A steady 6 px shift on a level and an upright guide covers all four directions.
it('names the side the ink sits on', () => {
  expect(hint(() => 6)).toBe('Your line sits about 6 px too low');
  expect(hint(() => -6)).toBe('Your line sits about 6 px too high');
  expect(driftHint(upright(() => 6), upright(() => 0))).toBe('Your line sits about 6 px too far right');
  expect(driftHint(upright(() => -6), upright(() => 0))).toBe('Your line sits about 6 px too far left');
});
it('gives no direction when offsets cancel out or are zero', () => {
  expect(hint((i) => (i % 2 ? 6 : -6))).toBeNull();
  expect(hint(() => 0)).toBeNull();
});
it('needs an average offset of 3 px', () => {
  expect(hint(() => 2.99)).toBeNull();
  expect(hint(() => 3)).toBe('Your line sits about 3 px too low');
});
// Every fifth point is on the other side. Both averages are about 6 px, so only the 60% rule separates them.
it('needs 60% of the mean distance to point one way', () => {
  expect(hint((i) => (i % 5 ? 10 : -10.1))).toBeNull();
  expect(hint((i) => (i % 5 ? 10 : -10))).toBe('Your line sits about 6 px too low');
});
it('needs a guide and at least 10 ink points', () => {
  expect(driftHint([], level(() => 0))).toBeNull();
  expect(driftHint(level(() => 6), [])).toBeNull();
  expect(driftHint(level(() => 6).slice(0, 9), level(() => 0))).toBeNull();
  expect(driftHint(level(() => 6).slice(0, 10), level(() => 0))).not.toBeNull();
});
