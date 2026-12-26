import { describe, it, expect } from 'vitest';
import { defaultVanishingPoints, guideFor, pickDirection, projectOnLine, snapDirections } from '../src/engine/perspective';
import { buildSchedule } from '../src/engine/timelapse';
import type { LogEntry, Stroke } from '../src/engine/types';
import { buildReviewLesson, LESSONS, REVIEW_ID } from '../src/lessons';
import { dailyReview, emptyProgress, loadProgress, pickReview, recordLesson, recordReview, weakSpots, WEAK_BELOW } from '../src/store/progress';
import { DOC_H, DOC_W } from '../src/engine/types';
import { panViewByScreenDelta } from '../src/ui/Stage';

const lessons = [
  { id: 'a', steps: [1, 2, 3] },
  { id: 'b', steps: [1, 2, 3, 4] },
  { id: 'c', steps: [1] },
];

describe('weak-spot review', () => {
  it('finds the lowest-scoring steps from 1.0 / 1.1 data (best scores only)', () => {
    const p = loadProgress({
      getItem: () =>
        JSON.stringify({
          version: 1,
          lessons: {
            a: { bestScore: 80, bestGrade: 'B', lastScore: 80, stepBest: [95, 40, 70], completions: 1, lastCompletedAt: '' },
            b: { bestScore: 90, bestGrade: 'A', lastScore: 90, stepBest: [90, 92, 60, 99], completions: 1, lastCompletedAt: '' },
          },
          streak: { current: 3, best: 3, lastDay: '2026-12-10' },
        }),
    });
    expect(weakSpots(p, lessons)).toEqual([
      { lessonId: 'a', step: 1, score: 40 },
      { lessonId: 'b', step: 2, score: 60 },
      { lessonId: 'a', step: 2, score: 70 },
    ]);
  });

  it('prefers your most recent attempt once one is recorded', () => {
    let p = recordLesson(emptyProgress(), 'a', 90, 'A', [95, 95, 95]);
    p = recordLesson(p, 'a', 60, 'C', [95, 30, 95]);
    expect(p.lessons.a.stepBest[1]).toBe(95);
    expect(weakSpots(p, lessons)).toEqual([{ lessonId: 'a', step: 1, score: 30 }]);
  });

  it('keeps the set varied: two per lesson first, then fills up to five, weakest first', () => {
    const spots = [0, 1, 2, 3].map((step) => ({ lessonId: 'b', step, score: 10 + step })).concat([{ lessonId: 'a', step: 0, score: 50 }, { lessonId: 'c', step: 0, score: 60 }]);
    expect(pickReview(spots)).toEqual([
      { lessonId: 'b', step: 0 },
      { lessonId: 'b', step: 1 },
      { lessonId: 'b', step: 2 },
      { lessonId: 'a', step: 0 },
      { lessonId: 'c', step: 0 },
    ]);
  });

  it('picks the day’s set once and keeps it until tomorrow', () => {
    const p0 = recordLesson(emptyProgress(), 'b', 50, 'D', [40, 50, 60, 70]);
    const r1 = dailyReview(p0, lessons, '2026-12-11');
    expect(r1.items).toHaveLength(4);
    expect(r1.progress.review).toMatchObject({ day: '2026-12-11', done: false });
    const r2 = dailyReview(r1.progress, lessons, '2026-12-11');
    expect(r2.items).toBe(r1.items);
    expect(dailyReview(r1.progress, lessons, '2026-12-12').progress.review?.day).toBe('2026-12-12');
  });

  it('writes review scores back to the lessons and counts toward the streak', () => {
    const p0 = { ...recordLesson(emptyProgress(), 'b', 50, 'D', [40, 50, 60, 70]), streak: { current: 2, best: 5, lastDay: '2026-12-10' } };
    const p = recordReview(p0, [{ lessonId: 'b', step: 0 }, { lessonId: 'b', step: 1 }], [88, 30], '2026-12-11');
    expect(p.lessons.b.stepBest.slice(0, 2)).toEqual([88, 50]);
    expect(p.lessons.b.stepLast?.slice(0, 2)).toEqual([88, 30]);
    expect(p.lessons.b.bestScore).toBe(50);
    expect(p.review).toMatchObject({ day: '2026-12-11', done: true, score: 59 });
    expect(p.streak.current).toBe(3);
    expect(weakSpots(p, lessons).map((w) => w.step)).toEqual([1, 2, 3]);
  });

  it('says nothing is weak when every step is at or above the bar', () => {
    const p = recordLesson(emptyProgress(), 'c', 99, 'A', [WEAK_BELOW]);
    expect(weakSpots(p, lessons)).toEqual([]);
    expect(dailyReview(p, lessons).items).toEqual([]);
  });

  it('builds a review lesson from real lesson steps with their lead-up', () => {
    const scene = LESSONS.find((l) => l.category === 'Full Scenes')!;
    const items = [
      { lessonId: LESSONS[0].id, step: 0 },
      { lessonId: scene.id, step: 8 },
      { lessonId: 'no-such-lesson', step: 0 },
    ];
    const r = buildReviewLesson(items);
    expect(r.id).toBe(REVIEW_ID);
    expect(r.steps).toHaveLength(2);
    expect(r.review).toEqual(items.slice(0, 2));
    expect(r.steps[1].path).toBe(scene.steps[8].path);
    expect(r.steps[1].tool).toBe(scene.steps[8].tool);
    expect(r.steps[1].context).toHaveLength(8);
    expect(r.steps[0].context).toEqual([]);
  });
});

describe('perspective ruler', () => {
  it('snaps a stroke heading toward a vanishing point onto that line', () => {
    const g = guideFor(2, defaultVanishingPoints(2));
    const s = { x: 800, y: 700 };
    const dirs = snapDirections(g, s);
    expect(dirs).toHaveLength(3); // two vanishing points + upright
    // Moving roughly toward the right-hand point (1510, 420).
    const d = pickDirection(dirs, { x: 60, y: -20 })!;
    const q = projectOnLine(s, d, { x: 1000, y: 640 });
    const vp = g.vps[1];
    // The snapped point lies on the line from the start to the vanishing point.
    const cross = (q.x - s.x) * (vp.y - s.y) - (q.y - s.y) * (vp.x - s.x);
    expect(Math.abs(cross)).toBeLessThan(1e-6);
  });

  it('picks the upright line for a mostly vertical move in 2-point', () => {
    const g = guideFor(2, defaultVanishingPoints(2));
    const d = pickDirection(snapDirections(g, { x: 800, y: 500 }), { x: 3, y: 50 })!;
    expect(d).toEqual({ x: 0, y: 1 });
  });

  it('offers flat and upright lines in 1-point, only vanishing points in 3-point', () => {
    expect(guideFor(1, defaultVanishingPoints(1))).toMatchObject({ horizontal: true, vertical: true });
    const g3 = guideFor(3, defaultVanishingPoints(3));
    expect(g3).toMatchObject({ horizontal: false, vertical: false });
    expect(snapDirections(g3, { x: 400, y: 300 })).toHaveLength(3);
  });
});

describe('timelapse', () => {
  const stroke = (n: number, timed: boolean): Stroke => ({
    id: n,
    tool: 'liner',
    layer: 'ink',
    color: '#fff',
    size: 4,
    opacity: 1,
    pressureWidth: true,
    pressureOpacity: false,
    seed: 1,
    points: Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0, p: 1, tilt: 0, t: timed ? i * 50 : undefined })),
  });

  it('keeps real timing within a stroke and shortens the pauses between', () => {
    const log: LogEntry[] = [{ kind: 'stroke', stroke: stroke(1, true) }, { kind: 'clear', layer: 'ink', at: 0 }, { kind: 'stroke', stroke: stroke(2, false) }];
    const { events, total } = buildSchedule(log);
    expect(events.map((e) => [e.start, e.dur])).toEqual([
      [0, 450],
      [590, 0],
      [870, 80],
    ]);
    expect(total).toBe(870 + 80 + 140);
  });
});

describe('panning along screen axes', () => {
  // A zoomed view in the middle of the page, so there is room to move every way.
  const view = { zoom: 4, ox: DOC_W * 0.375, oy: DOC_H * 0.375 };

  // Pan 40 px right and 20 px down on screen at 2 paper px per document unit; report how far the view moved.
  const moved = (deg: number, flip: boolean, scale = 1) => {
    const v = panViewByScreenDelta(view, 40, 20, 2, { rot: (deg * Math.PI) / 180, scale, flip });
    expect(v.zoom).toBe(view.zoom);
    return [v.ox - view.ox, v.oy - view.oy];
  };

  // Compare both axes with a tolerance, because the trigonometry is not exact.
  const expectMove = (actual: number[], x: number, y: number) => {
    expect(actual[0]).toBeCloseTo(x, 6);
    expect(actual[1]).toBeCloseTo(y, 6);
  };

  // At zero turn the axes match the page; a flip mirrors x, and quarter or half turns swap or reverse the axes.
  it('maps screen movement onto the page for turned and flipped views', () => {
    expectMove(moved(0, false), 20, 10);
    expectMove(moved(0, true), -20, 10);
    expectMove(moved(90, false), 10, -20);
    expectMove(moved(180, true), 20, -10);
  });

  // Paper drawn at half size covers twice as many document units for the same screen drag.
  it('allows for the paper being shrunk to fit', () => {
    expectMove(moved(0, false, 0.5), 40, 20);
  });

  // Huge drags must be clamped so the zoomed view never leaves the page.
  it('stops at the edges of the page', () => {
    const screen = { rot: 0, scale: 1, flip: false };
    // Far past each corner: the view stops where the paper still covers it.
    expect(panViewByScreenDelta(view, -1e6, -1e6, 2, screen)).toEqual({ zoom: 4, ox: 0, oy: 0 });
    expect(panViewByScreenDelta(view, 1e6, 1e6, 2, screen)).toEqual({ zoom: 4, ox: DOC_W * 0.75, oy: DOC_H * 0.75 });
  });
});
