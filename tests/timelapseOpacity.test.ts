// Purpose: check that the timelapse replay composites each layer once, at its layer opacity.
// Responsibility: run the real TimelapsePlayer in Node with tiny React hook and one-pixel canvas stand-ins.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildSchedule } from '../src/engine/timelapse';
import type { LayerId, LogEntry, ToolId } from '../src/engine/types';
import { TimelapsePlayer } from '../src/ui/Timelapse';
/** Hook storage: slots persist between renders, effects belong to the latest render. */
const hooks = vi.hoisted(() => ({ slots: [] as any[], next: 0, effects: [] as (() => void)[] }));
// There is no DOM here, so replace only the hooks the player uses; the test re-renders by hand.
vi.mock('react', () => {
  /** Return this call's slot number, filling the slot on the first render only. */
  const slot = (first: unknown) => {
    if (!(hooks.next in hooks.slots)) hooks.slots[hooks.next] = first;
    return hooks.next++;
  };
  return {
    useRef: (v: unknown) => hooks.slots[slot({ current: v })],
    useState: (v: unknown) => {
      const i = slot(v);
      return [hooks.slots[i], (n: unknown) => (hooks.slots[i] = typeof n === 'function' ? n(hooks.slots[i]) : n)];
    },
    useMemo: (fn: () => unknown) => fn(),
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => void) => hooks.effects.push(fn),
  };
});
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
/** Find the first element of `type` in a rendered JSX tree. */
function find(node: any, type: string): any {
  if (Array.isArray(node)) return node.map((n) => find(n, type)).find(Boolean);
  return node?.type === type ? node : node?.props && find(node.props.children, type);
}
/** Scrub the player to `time` (default: the last frame) and return its [construction, ink] composites. */
function replay(log: LogEntry[], constructionOpacity?: number, time = buildSchedule(log).total) {
  /** Render once with the stored hook state. */
  const render = () => {
    Object.assign(hooks, { next: 0, effects: [] });
    return TimelapsePlayer({ log, title: '', constructionOpacity, onClose: () => {} });
  };
  hooks.slots = [];
  const tree = render();
  const out = (find(tree, 'canvas').props.ref.current = fakeCanvas());
  // The slider pauses playback and sets the time; the next render's effects then draw that frame.
  find(tree, 'input').props.onChange({ target: { value: String(time) } });
  render();
  hooks.effects.forEach((run) => run());
  return out.draws;
}
// Provide just the globals the player touches.
beforeEach(() => {
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal('window', { addEventListener: () => {} });
});
afterEach(() => vi.unstubAllGlobals());
// Full source coverage proves 0.4 is not also multiplied into the overlapping strokes.
it('composites a 0.4 layer once, for finished strokes and the stroke in progress', () => {
  const log = [dot('construction'), dot('construction')];
  // Time 10 is inside the first stroke; leaving out the time means the last frame.
  for (const time of [10, undefined]) expect(replay(log, 0.4, time)[0]).toEqual({ alpha: 0.4, source: 1 });
});
// Current behaviour: the player's own default (0.8) stands in for a missing Construction opacity.
it('uses the player default when no opacity is given', () => {
  expect(replay([dot('construction'), dot('ink')]).map((d) => d.alpha)).toEqual([0.8, 1]);
});
// Known gap: task 174 expects 1 here, but allows no runtime change. Drop `.fails` once the default is 1.
it.fails('replays at 1 when no opacity is given', () => {
  expect(replay([dot('construction')])[0].alpha).toBe(1);
});
it('keeps two layers at their own opacity', () => {
  expect(replay([dot('construction'), dot('ink')], 0.4)).toEqual([{ alpha: 0.4, source: 1 }, { alpha: 1, source: 1 }]);
});
// The eraser must empty its own faded layer completely and leave ink alone.
it('erases fully within a faded layer', () => {
  expect(replay([dot('construction'), dot('ink'), dot('construction', 'hardEraser')], 0.4)).toEqual([{ alpha: 0.4, source: 0 }, { alpha: 1, source: 1 }]);
});
