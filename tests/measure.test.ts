// Checks the angle and ratio arithmetic of the sight-measuring overlay.
import { describe, expect, it } from 'vitest';
import { measure } from '../src/ui/MeasureOverlay';
// Every drag starts at the origin, so each end point is also its delta.
const o = { x: 0, y: 0 };
describe('measure', () => {
  // Level, plumb, and the same diagonal dragged toward each quadrant.
  it('reads the tilt from horizontal', () => {
    expect([measure(o, { x: 10, y: 0 }).angle, measure(o, { x: 0, y: 10 }).angle]).toEqual([0, 90]);
    for (const [x, y] of [[5, 5], [-5, 5], [5, -5], [-5, -5]]) expect(measure(o, { x, y }).angle).toBe(45);
  });
  // A missing or zero unit falls back to 1 instead of dividing by zero.
  it('compares the length with the unit', () => {
    expect([10, undefined, 0].map((unit) => measure(o, { x: 15, y: 0 }, unit).ratio)).toEqual([1.5, 1, 1]);
  });
});
