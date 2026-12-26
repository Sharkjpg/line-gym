/**
 * Purpose: regression tests for drill session totals beyond the 24-thumbnail cap.
 * Responsibility: drive the real useDrillRunner hook and DrillPanel without a DOM.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDrillRunner } from '../src/modes/useDrillRunner';
import { emptyProgress, Progress } from '../src/store/progress';
import { DrillPanel } from '../src/ui/Panels';

// Minimal hook store: state and refs persist by call order across manual renders.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, on: false, next: null as number | null }));

// Replace the hooks only while a test renders the runner; DrillPanel uses real React.
vi.mock('react', async (load) => {
  const real = await load<typeof import('react')>();
  // Returns the slot for this call position, creating it on the first render.
  const slot = <T>(init: () => T): T => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = init();
    return hooks.slots[i] as T;
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => ({ v: init }));
      // Apply updaters immediately, as React eventually would.
      return [s.v, (n: unknown) => (s.v = typeof n === 'function' ? (n as (v: unknown) => unknown)(s.v) : n)];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })),
    useCallback: (f: unknown) => f,
    // The timer loop is not exercised; rounds are advanced with skip().
    useEffect: () => {},
  };
});

// The score of each round is whatever the test queued; path sampling needs a DOM.
vi.mock('../src/scoring/path', () => ({ sampleSvgPathDom: () => [] }));
vi.mock('../src/modes/useLessonRunner', () => ({
  scoreEngineStrokes: () => (hooks.next == null ? null : { score: hooks.next }),
}));

// Stands in for the app's saved progress; setProgress writes it and the hook reads it on the next render.
let progress: Progress;
const setProgress = vi.fn((p: Progress) => void (progress = p));
// No engine means an unscored round; `hooks.next` toggles between the two.
const engine = { reset() {}, nextStrokeId: () => 0, isEmpty: () => true };

// Re-runs the hook so callbacks and returned state are current.
const render = () => {
  hooks.i = 0;
  return useDrillRunner({
    engine: () => (hooks.next == null ? null : (engine as never)),
    refs: [],
    setRef: () => {},
    setGuides: () => {},
    progress,
    setProgress,
  });
};

// Plays one session with one round per entry; the last round is closed by stop().
const session = (scores: (number | null)[]) => {
  render().start();
  scores.forEach((score, i) => {
    hooks.next = score;
    // Every round but the last ends with skip(), which records it and advances the session.
    if (i < scores.length - 1) render().skip();
    // The last round ends with stop(), which records it and saves the session to progress.
    else render().stop();
  });
  return render();
};

// Clear hook state, saved progress and call counts so no test inherits another's session.
beforeEach(() => {
  hooks.slots = [];
  progress = emptyProgress();
  setProgress.mockClear();
});

// Session totals must stay complete even though the thumbnail history is capped.
describe('drill session totals', () => {
  it('keeps all 25 rounds while capping thumbnails at 24', () => {
    // The first round is the one that falls out of the history.
    const run = session([100, ...Array(24).fill(50)]);
    expect(run.rounds).toHaveLength(24);
    expect(run.totals).toEqual({ count: 25, scored: 25, sum: 1300 });
    expect(progress.drills).toEqual({ rounds: 25, sessions: 1, bestAvg: 52 });

    // The panel heading reports the session, not the capped history.
    const html = renderToStaticMarkup(createElement(DrillPanel, { config: run.config, onConfig: () => {}, running: false, onStart: () => {}, onStop: () => {}, rounds: run.rounds, totals: run.totals }));
    expect(html).toContain('25 rounds');
    expect(html).toContain('avg 52%');
  });

  // A round with no score adds to the round count but must not drag the average down.
  it('excludes unscored rounds from the average but counts them', () => {
    session([80, null, 90, null]);
    expect(progress.drills).toEqual({ rounds: 4, sessions: 1, bestAvg: 85 });
  });

  // Totals belong to one session, while saved progress accumulates across sessions.
  it('resets between sessions and saves each exactly once', () => {
    session([90, 90]);
    // A repeated stop on an ended session must not save again.
    render().stop();
    const second = session([40]);
    expect(second.totals).toEqual({ count: 1, scored: 1, sum: 40 });
    expect(setProgress).toHaveBeenCalledTimes(2);
    expect(progress.drills).toEqual({ rounds: 3, sessions: 2, bestAvg: 90 });
  });
});
