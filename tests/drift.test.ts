// Unit tests for the drift hint: each direction, and the cases that must stay silent.
import { describe, expect, it } from 'vitest';
import { driftHint } from '../src/scoring/drift';
import type { Point } from '../src/scoring/path';

/** 51 points, 6 px apart, along a level or an upright line; `off(i)` shifts point i sideways. */
const level = (off: (i: number) => number): Point[] => Array.from({ length: 51 }, (_, i) => ({ x: 100 + i * 6, y: 500 + off(i) }));
const upright = (off: (i: number) => number): Point[] => level(off).map((p) => ({ x: p.y, y: p.x }));

describe('driftHint', () => {
  it('names the side the ink sits on', () => {
    expect(driftHint(level(() => 6), level(() => 0))).toBe('Your line sits about 6 px too low');
    expect(driftHint(level(() => -6), level(() => 0))).toBe('Your line sits about 6 px too high');
    expect(driftHint(upright(() => 6), upright(() => 0))).toBe('Your line sits about 6 px too far right');
    expect(driftHint(upright(() => -6), upright(() => 0))).toBe('Your line sits about 6 px too far left');
  });

  it('gives no direction for scattered or accurate ink', () => {
    expect(driftHint(level((i) => (i % 2 ? 6 : -6)), level(() => 0))).toBeNull();
    expect(driftHint(level(() => 0), level(() => 0))).toBeNull();
  });

  it('needs a guide and at least 10 ink points', () => {
    const low = level(() => 6);
    expect(driftHint([], level(() => 0))).toBeNull();
    expect(driftHint(low, [])).toBeNull();
    expect(driftHint(low.slice(0, 9), level(() => 0))).toBeNull();
    expect(driftHint(low.slice(0, 10), level(() => 0))).not.toBeNull();
  });
});
