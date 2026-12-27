/**
 * Purpose: regression tests for zooming to the active lesson step.
 * Responsibility: check the guide box, framing math and the restore / drop rules.
 */
import { describe, expect, it } from 'vitest';
import { screenToLocal } from '../src/engine/DrawingEngine';
import { DOC_H, DOC_W } from '../src/engine/types';
import { frameView, guideBox, keptStepZoom, pressStepZoom } from '../src/modes/stepZoom';
import { FIT_VIEW, MAX_ZOOM } from '../src/ui/Stage';
const step = { path: 'M 400 300 L 600 400' };

// Covers the guide box, the framing and the toggle state together.
describe('step zoom', () => {
  it('centers the box with a 15% margin on the tighter side', () => {
    const v = frameView(guideBox(step.path)!);
    expect(Math.max(200 / (DOC_W / v.zoom), 100 / (DOC_H / v.zoom))).toBeCloseTo(0.7);
    expect(v.ox + DOC_W / v.zoom / 2).toBeCloseTo(500);
    expect(v.oy + DOC_H / v.zoom / 2).toBeCloseTo(350);
  });
  it('keeps the box corners on the paper when turned 90 degrees or flipped', () => {
    const v = frameView(guideBox(step.path)!);
    // Try both orientations, since flipping mirrors the horizontal screen axis.
    for (const flip of [false, true])
      // All four corners of the step box must stay inside the zoomed view.
      for (const [x, y] of [[400, 300], [600, 300], [400, 400], [600, 400]]) {
        // Corner offset from the paper centre, taken through the 90 degree screen transform and back.
        const px = x - v.ox - DOC_W / v.zoom / 2;
        const py = y - v.oy - DOC_H / v.zoom / 2;
        const l = screenToLocal(-py, flip ? -px : px, { rot: Math.PI / 2, scale: 1, flip });
        expect(Math.abs(l.lx)).toBeLessThan(DOC_W / v.zoom / 2);
        expect(Math.abs(l.ly)).toBeLessThan(DOC_H / v.zoom / 2);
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
