/**
 * Purpose: tests for the faint full-drawing preview (ghost guide) in guided lessons.
 * Responsibility: drive the real useLessonRunner hook without a DOM and check what it passes to setGuides.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS } from '../src/lessons';
import type { Lesson } from '../src/lessons';
import { useLessonRunner } from '../src/modes/useLessonRunner';
import { emptyProgress } from '../src/store/progress';
import type { Guides } from '../src/ui/Stage';

// Minimal hook store: state and refs persist by call order across manual renders.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0 }));

vi.mock('react', async (load) => {
  // Returns the slot for this call position, creating it on the first render.
  const slot = <T>(init: () => T): T => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = init();
    return hooks.slots[i] as T;
  };
  return {
    ...(await load<object>()),
    useState: (init: unknown) => {
      const s = slot(() => ({ v: init }));
      // Apply updaters immediately; the next render reads the new value.
      return [s.v, (n: unknown) => (s.v = typeof n === 'function' ? (n as (v: unknown) => unknown)(s.v) : n)];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })),
    useCallback: (f: unknown) => f,
    useMemo: (f: () => unknown) => f(),
    // Run effects on every render so the latest guides are always sent.
    useEffect: (f: () => void) => void f(),
  };
});

// Path sampling needs a DOM, and no stroke is scored here.
vi.mock('../src/scoring/path', async (load) => ({ ...(await load<object>()), sampleSvgPathDom: () => [] }));

const setGuides = vi.fn<(g: Guides) => void>();
// Re-runs the hook so its effects see the current state and option.
const render = (showGhost: boolean) => {
  hooks.i = 0;
  return useLessonRunner({ engine: () => null, progress: emptyProgress(), setProgress: () => {}, autoAdvance: false, setGuides, showGhost });
};
// Starts a lesson, renders once more and returns the guides that render produced.
const guidesFor = (lesson: Lesson, showGhost: boolean) => {
  render(showGhost).start(lesson);
  render(showGhost);
  return setGuides.mock.lastCall![0];
};
const lesson = LESSONS[0];
const full = lesson.steps.map((s) => s.path).join(' ');

// Start each test with a fresh hook store and no recorded guide calls, so nothing carries over.
beforeEach(() => {
  hooks.slots = [];
  setGuides.mockClear();
});

// Covers what reaches setGuides for the ghost: option on, option off, review and finished lessons.
describe('lesson ghost preview', () => {
  it('sends every step path as the ghost when turned on', () => {
    expect(guidesFor(lesson, true).ghost).toBe(full);
  });

  // Unticking the box must drop the ghost key on the next render, not leave the old drawing behind.
  it('omits the ghost when turned off, including after it was on', () => {
    expect(guidesFor(lesson, false)).not.toHaveProperty('ghost');
    render(true);
    expect(setGuides.mock.lastCall![0].ghost).toBe(full);
    render(false);
    expect(setGuides.mock.lastCall![0]).not.toHaveProperty('ghost');
  });

  // A review flag alone must suppress the ghost, even with the option on.
  it('omits the ghost for a review lesson', () => {
    expect(guidesFor({ ...lesson, review: [] }, true)).not.toHaveProperty('ghost');
  });

  // The finished view already shows every stroke as done, so no ghost should be sent with it.
  it('omits the ghost once the lesson is complete', () => {
    guidesFor(lesson, true);
    // Skip through every step; the last skip finishes the lesson.
    for (let i = 0; i < lesson.steps.length; i++) render(true).skip();
    expect(render(true).run.complete).not.toBeNull();
    expect(setGuides.mock.lastCall![0]).not.toHaveProperty('ghost');
  });

  // Joined paths stay in place only if each one starts with an absolute move.
  it('has lesson paths that are safe to join', () => {
    for (const l of LESSONS) for (const s of l.steps) expect(s.path.trimStart()[0]).toBe('M');
  });
});
