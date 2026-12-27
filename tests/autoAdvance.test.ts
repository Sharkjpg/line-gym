// Tests for the lesson auto-advance timer: it fires when left alone and is cancelled when drawing resumes.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLessonRunner } from '../src/modes/useLessonRunner';

// Node has no SVG DOM, so every step path samples to one level 300 px guide.
vi.mock('../src/scoring/path', async (load) => ({ ...(await load<object>()), sampleSvgPathDom: () => [guide] }));
const guide = Array.from({ length: 76 }, (_, i) => ({ x: i * 4, y: 100 }));

// The hook uses window timers, which Node lacks: point `window` at the faked globals.
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
});
// Restore real timers and globals so nothing leaks into other tests.
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Starts a two-step lesson and scores one full trace, which schedules the auto-advance. */
function passStep() {
  // advance() asks for the next stroke id when it moves to step two, so extra calls reveal an advance.
  const nextStrokeId = vi.fn(() => 0);
  // Fake engine: an unturned screen and one stroke lying exactly on the guide, so scoring always passes.
  const engine = () => ({ screenTransform: () => ({ rot: 0, flip: false }), reset() {}, nextStrokeId, strokesSince: () => [{ points: guide }] }) as any;
  let hook!: ReturnType<typeof useLessonRunner>;
  // Server rendering re-runs after a render-time update: first pass starts, second scores, third holds the result.
  const Probe = () => {
    hook = useLessonRunner({ engine, progress: {} as any, setProgress() {}, autoAdvance: true, setGuides() {} });
    if (!hook.run.lesson) hook.start({ id: 't', steps: [{ path: '' }, { path: '' }] } as any);
    else if (!hook.run.current) hook.onStroke();
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  // The case under test: a pass with nothing marked as missed.
  expect(hook.run.current).toMatchObject({ passed: true, coverage: 1, segments: [] });
  // Forget the call made by start().
  nextStrokeId.mockClear();
  return { hook, nextStrokeId };
}

// Left alone after a pass, the advance must not fire before 900 ms and must fire exactly once at 900 ms.
it('advances 900 ms after a near-complete pass', () => {
  const { nextStrokeId } = passStep();
  vi.advanceTimersByTime(899);
  expect(nextStrokeId).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(nextStrokeId).toHaveBeenCalledTimes(1);
});

// Drawing again must cancel the pending advance, so the step cannot change under the user's pen.
it('cancels the advance while drawing and reschedules it on stroke end', () => {
  const { hook, nextStrokeId } = passStep();
  vi.advanceTimersByTime(500);
  // A new stroke starts before the deadline, so waiting long past it must not advance.
  hook.onDrawing();
  vi.advanceTimersByTime(5000);
  expect(nextStrokeId).not.toHaveBeenCalled();
  // Finishing that stroke scores again and starts a fresh 900 ms wait.
  hook.onStroke();
  vi.advanceTimersByTime(900);
  expect(nextStrokeId).toHaveBeenCalledTimes(1);
});
