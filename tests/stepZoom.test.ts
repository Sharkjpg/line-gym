/**
 * Purpose: regression tests for zooming to the active lesson step.
 * Responsibility: check the guide box, framing math and the restore / drop rules.
 */
import { describe, expect, it } from 'vitest';
import { DOC_H, DOC_W } from '../src/engine/types';
import { frameView, guideBox, keptStepZoom, pressStepZoom } from '../src/modes/stepZoom';
import { FIT_VIEW, MAX_ZOOM, rotationFit } from '../src/ui/Stage';
const step = { path: 'M 400 300 L 600 400' };

describe('step zoom', () => {
  it('centers the box with a 15% margin on the tighter side', () => {
    const v = frameView(guideBox(step.path)!);
    expect(Math.max(200 / (DOC_W / v.zoom), 100 / (DOC_H / v.zoom))).toBeCloseTo(0.7);
    expect(v.ox + DOC_W / v.zoom / 2).toBeCloseTo(500);
    expect(v.oy + DOC_H / v.zoom / 2).toBeCloseTo(350);
  });
  // Zooming must not push any part of the step off screen when the paper is turned or mirrored.
  it('keeps the box corners inside the visible stage at every rotation, flipped or not', () => {
    const v = frameView({ x: 400, y: 450, w: 800, h: 100 }); // Wide, so it would overflow at 90 degrees without the refit.
    // A 1200x700 stage as Stage lays it out (16px padding, paper at page ratio), turned in 15 degree steps.
    const [aw, ah, pw] = [1168, 668, Math.floor(DOC_W * (668 / DOC_H))];
    for (let deg = 0; deg < 360; deg += 15)
      for (const flip of [1, -1])
        for (const [x, y] of [[400, 450], [1200, 450], [400, 550], [1200, 550]]) {
          // CSS order: mirror, shrink by Stage's own fit scale, then rotate about the paper centre.
          const [s, r] = [rotationFit(pw, ah, deg, aw, ah), (deg * Math.PI) / 180];
          const px = (((x - v.ox) * v.zoom * pw) / DOC_W - pw / 2) * s * flip;
          const py = (((y - v.oy) * v.zoom * ah) / DOC_H - ah / 2) * s;
          expect(Math.abs(px * Math.cos(r) - py * Math.sin(r))).toBeLessThan(aw / 2);
          expect(Math.abs(px * Math.sin(r) + py * Math.cos(r))).toBeLessThan(ah / 2);
        }
  });
  it('clamps zoom and stays finite for flat, point and empty guides', () => {
    expect(frameView({ x: 0, y: 0, w: DOC_W, h: DOC_H })).toEqual(FIT_VIEW);
    expect(frameView(guideBox('M 100 100 L 100 100')!).zoom).toBe(MAX_ZOOM);
    // A zero-height box must not turn any view value into NaN or Infinity.
    for (const n of Object.values(frameView(guideBox('M 100 100 L 300 100')!))) expect(Number.isFinite(n)).toBe(true);
    expect(pressStepZoom(null, FIT_VIEW, { path: '' })).toEqual({ view: FIT_VIEW, saved: null });
  });
  it('restores on the second press and drops after a hand move or step change', () => {
    const first = pressStepZoom(null, FIT_VIEW, step); // Framed, with the fitted view saved.
    expect(pressStepZoom(first.saved, first.view, step)).toEqual({ view: FIT_VIEW, saved: null });
    expect(keptStepZoom(first.saved, { ...first.view }, step)).toBeNull(); // A hand move yields a new object.
    expect(keptStepZoom(first.saved, first.view, { ...step })).toBeNull();
    expect(keptStepZoom(first.saved, first.view, undefined)).toBeNull();
  });
});
