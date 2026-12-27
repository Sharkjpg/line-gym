// Checks the partial-guide geometry behind the lesson "Show me" demo.
import { describe, expect, it } from 'vitest';
import { demoPrefix } from '../src/modes/guideDemo';

// Two separate subpaths of length 10 and 30, far apart, so any joining would show.
const a = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
const b = [{ x: 100, y: 0 }, { x: 100, y: 30 }];

describe('demoPrefix', () => {
  // The ends and the middle of the animation.
  it('returns nothing at 0, part at 0.5 and everything at 1', () => {
    expect(demoPrefix([a, b], 0)).toEqual([]);
    // Half of 40 is all of the first line and 10 units into the second.
    expect(demoPrefix([a, b], 0.5)).toEqual([a, [b[0], { x: 100, y: 10 }]]);
    expect(demoPrefix([a, b], 1)).toEqual([a, b]);
  });

  // Frame timing can overshoot, so the fraction is clamped.
  it('clamps out-of-range fractions', () => {
    expect(demoPrefix([a, b], -1)).toEqual([]);
    expect(demoPrefix([a, b], 2)).toEqual([a, b]);
  });

  // Degenerate guides draw nothing.
  it('handles empty and zero-length input', () => {
    expect(demoPrefix([], 0.5)).toEqual([]);
    expect(demoPrefix([[]], 1)).toEqual([]);
    expect(demoPrefix([[a[0], a[0]]], 1)).toEqual([]);
  });
});
