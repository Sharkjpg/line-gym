/**
 * Purpose: regression tests for zooming to the active lesson step.
 * Responsibility: check the guide box, framing math and the restore / drop rules.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawingEngine, UNDO_LIMIT, type BrushState } from '../src/engine/DrawingEngine';
import { DOC_H, DOC_W, type Stroke, type ToolId } from '../src/engine/types';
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

// Z outside lesson steps: what counts as drawn, and the frame / restore round trip.
describe('drawing zoom', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Engine on a fake DOM whose 2D context accepts every call. */
  function makeEngine() {
    const ctx: object = new Proxy({}, { get: () => () => ctx, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
    return new DrawingEngine({ style: {}, appendChild: () => {}, addEventListener: () => {} } as unknown as HTMLElement, {} as BrushState);
  }
  /** Commit a stroke the way pen up does, so undo, clear and baking see it. */
  function draw(engine: DrawingEngine, points: [number, number][], tool: ToolId = 'liner') {
    const stroke = { tool, layer: 'ink', size: 10, pressureWidth: false, points: points.map(([x, y]) => ({ x, y, p: 1, tilt: 0 })) } as Stroke;
    engine.layers.ink.strokes.push(stroke);
    engine['pushOp']({ kind: 'stroke', layer: 'ink', stroke });
  }

  // The box grows by half the 10px brush on each side, and the far eraser dab must not stretch it.
  it('bounds pen ink with half the width and ignores erasers', () => {
    const engine = makeEngine();
    draw(engine, [[100, 200], [300, 400]]);
    draw(engine, [[900, 900]], 'hardEraser');
    expect(engine.drawnBounds()).toEqual({ x: 95, y: 195, w: 210, h: 210 });
  });
  it('ignores empty, undone and cleared pages, saving no view', () => {
    const engine = makeEngine();
    const target = { bounds: () => engine.drawnBounds() };
    expect(pressStepZoom(null, FIT_VIEW, target)).toEqual({ view: FIT_VIEW, saved: null });
    draw(engine, [[100, 200]]);
    engine.undo();
    expect(engine.drawnBounds()).toBeNull();
    engine.redo();
    engine.clearLayer('ink');
    expect(engine.drawnBounds()).toBeNull();
  });
  it('frames a single dot within the limits, then restores', () => {
    const engine = makeEngine();
    draw(engine, [[800, 500]]);
    const target = { bounds: () => engine.drawnBounds() };
    const first = pressStepZoom(null, FIT_VIEW, target);
    expect(first.view.zoom).toBe(MAX_ZOOM);
    // A dot has a tiny box: zoom must stop at the maximum with finite numbers, and a second press returns.
    for (const n of Object.values(first.view)) expect(Number.isFinite(n)).toBe(true);
    expect(pressStepZoom(first.saved, first.view, target)).toEqual({ view: FIT_VIEW, saved: null });
  });
  it('keeps strokes baked past the undo limit', () => {
    const engine = makeEngine();
    draw(engine, [[100, 100]]);
    // Overflowing the undo limit bakes the first stroke into the bitmap; its corner must stay in the box.
    for (let i = 0; i < UNDO_LIMIT; i++) draw(engine, [[500, 500]]);
    expect(engine.drawnBounds()).toEqual({ x: 95, y: 95, w: 410, h: 410 });
  });
});
