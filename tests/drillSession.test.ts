/**
 * Purpose: regression tests for drill session totals beyond the 24-thumbnail cap.
 * Responsibility: drive the real useDrillRunner hook and DrillPanel without a DOM.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDrill } from '../src/drills/generate';
import { useDrillRunner } from '../src/modes/useDrillRunner';
import { missedHint } from '../src/scoring/missed';
import { samplePath } from '../src/scoring/path';
import { emptyProgress, Progress } from '../src/store/progress';
import { DrillHud } from '../src/ui/Hud';
import { DrillPanel } from '../src/ui/Panels';

// Minimal hook store: state and refs persist by call order across manual renders.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, on: false, next: null as number | null, ink: [] as { x: number; y: number }[], view: { rot: 0, flip: false }, shapes: [] as unknown[] }));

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

// A level guide line; tests shift a copy of it to make drifting ink.
const LINE = vi.hoisted(() => Array.from({ length: 20 }, (_, i) => ({ x: i * 4, y: 100 })));
// The score of each round is whatever the test queued; path sampling needs a DOM.
vi.mock('../src/scoring/path', async (load) => ({ ...(await load<object>()), sampleSvgPathDom: () => hooks.shapes })); // `shapes`: guide subpaths; other samplers stay real
vi.mock('../src/modes/useLessonRunner', () => ({
  scoreEngineStrokes: () => (hooks.next == null ? null : { score: hooks.next, samples: { ink: hooks.ink, guide: hooks.shapes.length ? hooks.shapes.flat() : LINE } }), // joined shapes, else the line
}));

// Stands in for the app's saved progress; setProgress writes it and the hook reads it on the next render.
let progress: Progress;
const setProgress = vi.fn((p: Progress) => void (progress = p));
// No engine means an unscored round; `hooks.next` toggles between the two.
const engine = { reset() {}, nextStrokeId: () => 0, isEmpty: () => true, screenTransform: () => hooks.view };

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
  hooks.ink = [];
  hooks.view = { rot: 0, flip: false };
  hooks.shapes = [];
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

// The drift line belongs to the latest completed round and never crosses sessions.
describe('drill drift hint', () => {
  // Plays one scored round whose ink sits `dy` px below the guide, leaving the session running.
  const round = (dy: number) => {
    hooks.next = 80;
    hooks.ink = LINE.map((p) => ({ x: p.x, y: p.y + dy }));
    render().skip();
    return render();
  };

  // An accurate or unscored round removes the previous line.
  it('names a steady offset and clears it when a round has none', () => {
    render().start();
    expect(round(6).hint).toBe('Your line sits about 6 px too low');
    expect(round(0).hint).toBeNull();
    round(6);
    // No engine makes this round unscored.
    hooks.next = null;
    render().skip();
    expect(render().hint).toBeNull();
  });

  // A half turn puts page-low ink on the upper side of the screen.
  it('uses the view at scoring time and starts a new session with none', () => {
    render().start();
    hooks.view = { rot: Math.PI, flip: false };
    expect(round(6).hint).toBe('Your line sits about 6 px too high');
    // stop() records a final round with the same ink, so the line survives the session end.
    render().stop();
    expect(render().hint).not.toBeNull();
    render().start();
    expect(render().hint).toBeNull();
  });

  // The HUD prints the line with its round's score, also after the session has stopped.
  it('shows the line in the drill HUD', () => {
    // DrillHud requires its button handlers, but static markup never calls them.
    const noop = () => {};
    const html = renderToStaticMarkup(createElement(DrillHud, { running: false, paused: false, remaining: 0, total: 1, title: '', score: null, hint: 'Your line sits about 6 px too low', lastRoundScore: 80, onPause: noop, onSkip: noop, onStart: noop }));
    expect(html).toContain('Last round 80%: Your line sits about 6 px too low');
  });
});

// The coaching tip of the active shape is visible only while a session runs.
describe('drill coaching tip', () => {
  // Renders the HUD with a previous round's hint, so the tip's position relative to it can be checked.
  const hud = (running: boolean, tip?: string | null) => {
    // DrillHud requires its button handlers, but static markup never calls them.
    const noop = () => {};
    return renderToStaticMarkup(createElement(DrillHud, { running, paused: false, remaining: 0, total: 1, title: '', score: null, hint: 'Too low', lastRoundScore: 80, tip, onPause: noop, onSkip: noop, onStart: noop }));
  };
  const TIP = generateDrill('lines', 1).tip;

  // The tip sits above the last-round line while running and is gone when stopped.
  it('shows the tip only while running', () => {
    const html = hud(true, TIP);
    expect(html).toContain(TIP);
    expect(html.indexOf(TIP)).toBeLessThan(html.indexOf('Last round'));
    expect(hud(false, TIP)).not.toContain(TIP);
  });

  // A null or omitted tip adds no markup, matching what callers without the prop render.
  it('renders nothing extra without a tip', () => {
    expect(hud(true, null)).toBe(hud(true));
    expect(hud(true, null)).not.toContain('max-w-xs');
  });
});

// Without a drift hint the same line names the part of the guide that was left out.
describe('drill missed-part hint', () => {
  // Starts a session, plays one scored round with exactly this ink and returns the shown line.
  const hintFor = (ink: { x: number; y: number }[]) => {
    render().start();
    hooks.next = 80;
    hooks.ink = ink;
    render().skip();
    return render().hint;
  };
  const HALF = LINE.slice(0, 10); // ink that stops halfway, leaving the right end untraced

  // Drift wins over the gap, and a full accurate trace says nothing.
  it('names the missing side only when there is no drift', () => {
    expect(hintFor(HALF)).toBe('You left out part of the guide on the right');
    expect(hintFor(HALF.map((p) => ({ x: p.x, y: p.y + 6 })))).toBe('Your line sits about 6 px too low');
    expect(hintFor(LINE)).toBeNull();
  });

  // The paper is upside down when scored; turning it back afterwards must not reword the line.
  it('keeps the side seen at scoring time', () => {
    hooks.view = { rot: Math.PI, flip: false };
    expect(hintFor(HALF)).toBe('You left out part of the guide on the left');
    hooks.view = { rot: 0, flip: false };
    expect(render().hint).toBe('You left out part of the guide on the left');
  });
  // Samples a generated box for this seed: its 12 edges come back as one subpath each, so tests can drop whole edges.
  const box = (seed: number) => samplePath(generateDrill('boxes', seed).path, 6);
  // Without the three edges furthest right on the page, a turned view moves the named side around the screen.
  it('names a one-sided box gap as seen in each view', () => {
    // Averages an edge's x positions, which ranks the edges from left to right on the page.
    const midX = (edge: { x: number }[]) => edge.reduce((sum, p) => sum + p.x, 0) / edge.length;
    hooks.shapes = box(1);
    const ink = box(1).sort((a, b) => midX(a) - midX(b)).slice(0, -3).flat();
    // Scores the same ink unturned, half turned and quarter turned, expecting the side as each view shows it.
    for (const [rot, side] of [[0, 'on the right'], [Math.PI, 'on the left'], [Math.PI / 2, 'at the bottom']] as const) {
      hooks.view = { rot, flip: false };
      expect(hintFor(ink)).toBe(`You left out part of the guide ${side}`);
    }
  });
  // This box loses 9 edges, leaving gaps at both ends; it is checked flipped, then also turned a half turn.
  it('stays silent when a box has gaps on opposite sides', () => {
    hooks.shapes = box(12);
    const ink = box(12).filter((_, i) => [6, 7, 11].includes(i)).flat();
    for (const [rot, side] of [[0, 'at the top'], [Math.PI, 'at the bottom']] as const) {
      hooks.view = { rot, flip: true };
      // The unguarded line would name this side, so the silence below comes from the drill's box check.
      expect(missedHint(ink, box(12).flat(), undefined, hooks.view)).toBe(`You left out part of the guide ${side}`);
      expect(hintFor(ink)).toBeNull();
    }
  });
});
