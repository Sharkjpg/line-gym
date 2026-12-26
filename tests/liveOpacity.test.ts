// Purpose: check that the live (in-progress) stroke is shown at the active layer's opacity.
// Responsibility: stub just enough DOM to start a pointer stroke in Node and read the live canvas style.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawingEngine, type BrushState } from '../src/engine/DrawingEngine';
import type { LayerId } from '../src/engine/types';

/** The only canvas property these tests read. */
type FakeCanvas = { style: Record<string, string> };

/** Canvases in creation order; the engine makes construction, ink, then live. */
let canvases: FakeCanvas[] = [];

/** Minimal canvas: its context accepts the drawing calls of a single-dot liner stroke. */
function fakeCanvas() {
  // Only the style matters to these tests, so every drawing call is a no-op.
  const noop = () => {};
  // clearAll reads the size from ctx.canvas; zero is enough because nothing is rasterised.
  const ctx = { canvas: { width: 0, height: 0 }, save: noop, restore: noop, setTransform: noop, clearRect: noop, beginPath: noop, arc: noop, fill: noop };
  const canvas = { style: {} as FakeCanvas['style'], getContext: () => ctx, remove: noop };
  canvases.push(canvas);
  return canvas;
}

/** Build an engine on a fake host and press the pen down with brush opacity 0.8 on `layer`. */
function startStroke(layer: LayerId) {
  // Keep the engine's listeners so the test can fire pointerdown itself.
  const listeners: Record<string, (e: unknown) => void> = {};
  const host = {
    style: {},
    appendChild: () => {},
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
  } as unknown as HTMLElement;
  const brush: BrushState = { tool: 'liner', layer, color: '#fff', size: 4, opacity: 0.8, pressureWidth: false, pressureOpacity: false, smoothing: 0 };
  const engine = new DrawingEngine(host, brush);
  // Dim construction before the pen goes down; ink keeps its default of 1.
  engine.setLayerOpacity('construction', 0.25);
  listeners.pointerdown({ pointerType: 'mouse', button: 0, pointerId: 1, clientX: 0, clientY: 0, timeStamp: 0, preventDefault: () => {} });
  return { engine, live: canvases[2] };
}

// The preview must match what the stroke will look like once committed to its layer.
describe('live stroke layer opacity', () => {
  // Fresh canvas list per test so index 2 is always this engine's live canvas.
  beforeEach(() => {
    canvases = [];
    vi.stubGlobal('document', { createElement: fakeCanvas });
  });
  afterEach(() => vi.unstubAllGlobals());

  // 0.8 brush × 0.25 layer.
  it('multiplies brush and layer opacity when the stroke starts', () => {
    expect(startStroke('construction').live.style.opacity).toBe('0.2');
  });

  // Moving the layer slider with the pen down must update the preview at once.
  it('follows a layer opacity change mid-stroke', () => {
    const { engine, live } = startStroke('construction');
    engine.setLayerOpacity('construction', 0.5);
    expect(live.style.opacity).toBe('0.4');
  });

  // Dimming construction, before or during the stroke, must not touch an ink preview.
  it('leaves an ink stroke unaffected by construction opacity', () => {
    const { engine, live } = startStroke('ink');
    expect(live.style.opacity).toBe('0.8');
    engine.setLayerOpacity('construction', 0.5);
    expect(live.style.opacity).toBe('0.8');
  });
});
