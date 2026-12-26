// Purpose: check that DrawingEngine.exportCanvas composites layers at their set opacity.
// Responsibility: stub just enough DOM to record the alpha of every drawImage call in Node.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawingEngine, type BrushState } from '../src/engine/DrawingEngine';

/** Minimal canvas whose 2D context logs globalAlpha per drawImage and honours save/restore. */
function fakeCanvas() {
  const alphas: number[] = [];
  const saved: number[] = [];
  const ctx = {
    globalAlpha: 1,
    save: () => saved.push(ctx.globalAlpha),
    // Restore the alpha from the matching save so a leak would show up in later draws.
    restore: () => (ctx.globalAlpha = saved.pop()!),
    drawImage: () => alphas.push(ctx.globalAlpha),
    setTransform: () => {},
  };
  return { alphas, ctx, style: {} as Record<string, string>, getContext: () => ctx, remove: () => {} };
}

// The export only reads the brush at construction time, so its values do not matter here.
const brush = {} as BrushState;

// The constructor only appends canvases, sets a style and registers listeners on its host.
const host = () => ({ style: {}, appendChild: () => {}, addEventListener: () => {} }) as unknown as HTMLElement;

/** Export and return the alpha used for each layer composited onto the output. */
function exportAlphas(engine: DrawingEngine) {
  const out = engine.exportCanvas() as unknown as ReturnType<typeof fakeCanvas>;
  // The output context must be left as it was found.
  expect(out.ctx.globalAlpha).toBe(1);
  return out.alphas;
}

// Exported images must composite each visible layer at its set opacity.
describe('exportCanvas layer opacity', () => {
  let engine: DrawingEngine;

  // Every test gets fresh fake canvases and a fresh engine.
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    engine = new DrawingEngine(host(), brush);
  });
  afterEach(() => vi.unstubAllGlobals());

  // Order of the recorded alphas is draw order: construction, then ink.
  it('draws both layers fully opaque by default', () => {
    expect(exportAlphas(engine)).toEqual([1, 1]);
  });

  // Dimming construction must affect its export draw and canvas style, while ink stays opaque.
  it('applies construction opacity without leaking it onto ink', () => {
    engine.setLayerOpacity('construction', 0.25);
    expect(exportAlphas(engine)).toEqual([0.25, 1]);
    expect(engine.layers.construction.canvas.style.opacity).toBe('0.25');
  });

  // Out-of-range values must be limited in both the on-screen style and the export.
  it('clamps opacity to [0, 1]', () => {
    engine.setLayerOpacity('construction', -0.5);
    engine.setLayerOpacity('ink', 1.5);
    expect(exportAlphas(engine)).toEqual([0, 1]);
    expect(engine.layers.construction.canvas.style.opacity).toBe('0');
    expect(engine.layers.ink.canvas.style.opacity).toBe('1');
  });

  // A hidden layer must not be composited at all, even with an opacity set on it.
  it('skips hidden layers', () => {
    engine.setLayerOpacity('construction', 0.25);
    engine.setLayerVisible('construction', false);
    expect(exportAlphas(engine)).toEqual([1]);
  });
});
