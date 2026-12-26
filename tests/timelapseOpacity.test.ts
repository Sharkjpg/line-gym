// Purpose: check that the timelapse replay composites each layer once, at its layer opacity.
// Responsibility: run the real TimelapsePlayer in Node with tiny React hook and one-pixel canvas stand-ins.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildSchedule } from '../src/engine/timelapse';
import type { LayerId, LogEntry, ToolId } from '../src/engine/types';
import { TimelapsePlayer } from '../src/ui/Timelapse';
// Supply the output ref and capture the frame callback without starting the playback clock.
const hooks = vi.hoisted(() => ({
  useRef: vi.fn((current: unknown) => ({ current })),
  useCallback: vi.fn((draw: (time: number) => void) => draw),
}));
vi.mock('react', () => ({
  ...hooks, useState: (value: unknown) => [value], useMemo: (compute: () => unknown) => compute(), useEffect: () => {},
}));
/** Canvas reduced to one pixel's coverage; `draws` logs each drawImage alpha and source coverage. */
function fakeCanvas() {
  const canvas = { coverage: 0, draws: [] as { alpha: number; source: number }[], getContext: () => ctx };
  const saved: object[] = [], noop = () => {};
  /** Blend a mark into the pixel the way canvas does for the two modes the brushes use. */
  const mark = (a: number) => {
    const kept = canvas.coverage * (1 - a);
    canvas.coverage = ctx.globalCompositeOperation === 'destination-out' ? kept : a + kept;
  };
  const ctx = {
    globalAlpha: 1, globalCompositeOperation: 'source-over',
    save: () => saved.push({ ...ctx }),
    restore: () => Object.assign(ctx, saved.pop()),
    clearRect: () => (canvas.coverage = 0), fill: () => mark(ctx.globalAlpha),
    drawImage: (src: { coverage: number }) => {
      canvas.draws.push({ alpha: ctx.globalAlpha, source: src.coverage });
      mark(ctx.globalAlpha * src.coverage);
    },
    setTransform: noop, fillRect: noop, beginPath: noop, arc: noop,
  };
  return canvas;
}
/** A one-dot stroke; every dot lands on the same modelled pixel. */
const dot = (layer: LayerId, tool: ToolId = 'liner'): LogEntry => ({ kind: 'stroke', stroke: {
   id: 1, tool, layer, color: '#fff', size: 4, opacity: 1, pressureWidth: false, pressureOpacity: false, seed: 1, points: [{ x: 0, y: 0, p: 1, tilt: 0 }],
} });
/** Render a frame directly, defaulting to the finished drawing. */
function replay(log: LogEntry[], constructionOpacity?: number, inkOpacity?: number, time = buildSchedule(log).total) {
  const out = fakeCanvas();
  // The player's first ref is the visible canvas. Other refs hold offscreen state and timers.
  hooks.useRef.mockReturnValueOnce({ current: out });
  hooks.useCallback.mockClear();
  TimelapsePlayer({ log, title: '', constructionOpacity, inkOpacity, onClose: () => {} });
  hooks.useCallback.mock.calls[0][0](time);
  return out.draws;
}
// Offscreen canvases use the same pixel model as the output.
beforeEach(() => { vi.stubGlobal('document', { createElement: fakeCanvas }); });
afterEach(() => vi.unstubAllGlobals());
// Full source coverage proves 0.4 is not also multiplied into the overlapping strokes.
it('composites a 0.4 layer once, for finished strokes and the stroke in progress', () => {
  const log = [dot('construction'), dot('construction')];
  // Time 10 is inside the first stroke; leaving out the time means the last frame.
  for (const time of [10, undefined]) expect(replay(log, 0.4, undefined, time)[0]).toEqual({ alpha: 0.4, source: 1 });
});
// Saved sketches pass only a log and title, independent of the current drawing.
it('defaults both missing layer opacities to 1', () => {
  expect(replay([dot('construction'), dot('ink')]).map((d) => d.alpha)).toEqual([1, 1]);
});
it.each([0.65, 0])('composites ink at %s independently of construction', (ink) => {
  expect(replay([dot('construction'), dot('ink')], 0.4, ink)).toEqual([{ alpha: 0.4, source: 1 }, { alpha: ink, source: 1 }]);
});
// The eraser must empty its own faded layer completely and leave ink alone.
it('erases fully within a faded layer', () => {
  expect(replay([dot('construction'), dot('ink'), dot('construction', 'hardEraser')], 0.4)).toEqual([{ alpha: 0.4, source: 0 }, { alpha: 1, source: 1 }]);
});
