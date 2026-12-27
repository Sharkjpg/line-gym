// Purpose: check the Soft / Normal / Firm pen pressure setting.
// Responsibility: cover the curve, loading the saved value, and its single use on engine input (stubbed DOM).
import { afterEach, expect, it, vi } from 'vitest';
import { applyPressureFeel, DrawingEngine, type BrushState } from '../src/engine/DrawingEngine';
import { loadSettings } from '../src/store/settings';

// Each test installs its own fake globals.
afterEach(() => vi.unstubAllGlobals());

// The pure curve: every feel shares the end points, including for out-of-range input.
it('applyPressureFeel keeps the ends, bends the middle and clamps', () => {
  for (const feel of ['soft', 'normal', 'firm'] as const) expect([0, 1, -2, 3].map((p) => applyPressureFeel(p, feel))).toEqual([0, 1, 0, 1]);
  expect(applyPressureFeel(0.5, 'normal')).toBe(0.5);
  expect(applyPressureFeel(0.5, 'soft')).toBeGreaterThan(0.5);
  expect(applyPressureFeel(0.5, 'firm')).toBeLessThan(0.5);
});

// Saved settings, read from a fake localStorage holding each JSON string.
it('loadSettings keeps a known pressureFeel and falls back to normal', () => {
  // Stub storage to return this JSON, then report which pressureFeel the loader produces.
  const load = (json: string) => {
    vi.stubGlobal('localStorage', { getItem: () => json });
    return loadSettings().pressureFeel;
  };
  expect(['{}', '{"pressureFeel":"mushy"}', '{"pressureFeel":"firm"}'].map(load)).toEqual(['normal', 'normal', 'firm']);
});

// Engine input: the curve runs once per pen sample and never for the mouse.
it.each([
  ['pen', true, 0.5 ** 1.6],
  ['pen', false, 0.5],
  ['mouse', true, 1],
])('%s with pressure %s stores %f', (pointerType, pressureWidth, stored) => {
  // A 2D context where every method is a no-op, and a host that records its listeners.
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const on: Record<string, (e: unknown) => void> = {};
  const host = { style: {}, appendChild: () => {}, addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f), getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }) };
  const brush: BrushState = { tool: 'liner', layer: 'ink', color: '#fff', size: 4, opacity: 1, pressureWidth, pressureOpacity: false, smoothing: 0, pressureFeel: 'firm' };
  const engine = new DrawingEngine(host as unknown as HTMLElement, brush);
  // Build a minimal pointer event; clientX also serves as its timestamp, so samples stay in order.
  const ev = (type: string, clientX: number) => ({ type, clientX, clientY: 0, pointerType, pointerId: 1, button: 0, pressure: 0.5, timeStamp: clientX, preventDefault: () => {} });
  on.pointerdown(ev('pointerdown', 0));
  // Changing the setting mid-stroke must not affect this stroke.
  engine.setBrush({ pressureFeel: 'soft' });
  on.pointermove({ ...ev('pointermove', 1), getCoalescedEvents: () => [ev('pointermove', 1), ev('pointermove', 2)] });
  on.pointerup(ev('pointerup', 3));
  const points = engine.layers.ink.strokes[0].points;
  expect(points.length).toBe(4);
  // Every stored point, not just the first, must carry the pressure expected for this case.
  for (const q of points) expect(q.p).toBeCloseTo(stored);
});
