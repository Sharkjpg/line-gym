// Unit tests for the drift hint: each direction, both thresholds, and the cases that must stay silent.
import { expect, it } from 'vitest';
import { screenToLocal } from '../src/engine/DrawingEngine';
import { driftHint, toScreenOffset } from '../src/scoring/drift';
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

// The words follow the screen: a quarter turn clockwise moves "down" to "left", and a flip swaps left and right.
it('names directions as the turned or flipped view shows them', () => {
  // Asks for the hint under a given view (rotation in radians, optional flip), so each case below varies only those.
  const seen = (ink: Point[], guide: Point[], rot: number, flip: boolean) => driftHint(ink, guide, { rot, flip });
  const low = level(() => 6);
  const right = upright(() => 6);
  expect(seen(low, level(() => 0), Math.PI / 2, false)).toBe('Your line sits about 6 px too far left');
  expect(seen(right, upright(() => 0), 0, true)).toBe('Your line sits about 6 px too far left');
  // Flip then turn reads "too high"; turning first and flipping after would read "too low".
  expect(seen(right, upright(() => 0), Math.PI / 2, true)).toBe('Your line sits about 6 px too high');
  expect(seen(low, level(() => 0), 0, false)).toBe('Your line sits about 6 px too low');
});

// screenToLocal is the engine's screen-to-page mapping, so it must undo the helper at any angle.
it('is the inverse of the engine transform', () => {
  for (const flip of [false, true]) {
    const view = { rot: Math.PI / 6, scale: 1, flip };
    const s = toScreenOffset(3, 5, view);
    const page = screenToLocal(s.dx, s.dy, view);
    expect(page.lx).toBeCloseTo(3);
    expect(page.ly).toBeCloseTo(5);
  }
});
