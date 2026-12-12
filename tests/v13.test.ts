import { describe, it, expect } from 'vitest';
import { screenToLocal } from '../src/engine/DrawingEngine';
import { dailyReview, loadProgress, saveProgress, weakSpots } from '../src/store/progress';

const mem = (init: Record<string, string>) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

// Forward CSS transform of the paper: local offset → screen offset for `rotate(r) scale(s) [scaleX(-1)]`.
function forward(lx: number, ly: number, rotDeg: number, scale: number, flip: boolean) {
  const x = flip ? -lx : lx;
  const r = (rotDeg * Math.PI) / 180;
  return { dx: (x * Math.cos(r) - ly * Math.sin(r)) * scale, dy: (x * Math.sin(r) + ly * Math.cos(r)) * scale };
}

describe('flip canvas', () => {
  it('maps a mirrored pen position back to the right spot on the page', () => {
    // Pen 100px right of centre on a mirrored page is 100px left of centre on the page itself.
    expect(screenToLocal(100, 20, { rot: 0, scale: 1, flip: true })).toEqual({ lx: -100, ly: 20 });
    expect(screenToLocal(100, 20, { rot: 0, scale: 1, flip: false })).toEqual({ lx: 100, ly: 20 });
  });

  it('round-trips with rotation and scale, flipped or not', () => {
    for (const flip of [false, true]) {
      for (const rot of [0, 15, 90, -135]) {
        const { dx, dy } = forward(123, -45, rot, 0.62, flip);
        const l = screenToLocal(dx, dy, { rot: (rot * Math.PI) / 180, scale: 0.62, flip });
        expect(l.lx).toBeCloseTo(123, 6);
        expect(l.ly).toBeCloseTo(-45, 6);
      }
    }
  });
});

describe('1.2 data in 1.3', () => {
  const V12_BLOB = JSON.stringify({
    version: 1,
    lessons: {
      'two-point-box': {
        bestScore: 82,
        bestGrade: 'B',
        lastScore: 76,
        stepBest: [96, 91, 88, 70, 64],
        stepLast: [94, 90, 80, 55, 64],
        completions: 3,
        lastCompletedAt: '2026-12-11T04:00:00Z',
      },
    },
    streak: { current: 5, best: 5, lastDay: '2026-12-11' },
    review: { day: '2026-12-11', items: [{ lessonId: 'two-point-box', step: 3 }], done: true, score: 72 },
  });

  it('keeps scores, streak and the review set', () => {
    const s = mem({ 'linegym.progress.v1': V12_BLOB });
    const p = loadProgress(s);
    expect(p.lessons['two-point-box'].stepLast).toEqual([94, 90, 80, 55, 64]);
    expect(p.lessons['two-point-box'].completions).toBe(3);
    expect(p.streak.best).toBe(5);
    expect(p.review).toEqual({ day: '2026-12-11', items: [{ lessonId: 'two-point-box', step: 3 }], done: true, score: 72 });
    saveProgress(p, s);
    expect(loadProgress(s)).toEqual(p);
  });

  it('builds the next day’s review from the saved latest scores', () => {
    const p = loadProgress(mem({ 'linegym.progress.v1': V12_BLOB }));
    const lessons = [{ id: 'two-point-box', steps: [1, 2, 3, 4, 5] }];
    expect(weakSpots(p, lessons).map((w) => w.step)).toEqual([3, 4, 2]);
    const r = dailyReview(p, lessons, '2026-12-12');
    expect(r.items).toEqual([
      { lessonId: 'two-point-box', step: 3 },
      { lessonId: 'two-point-box', step: 4 },
      { lessonId: 'two-point-box', step: 2 },
    ]);
    expect(r.progress.review).toMatchObject({ day: '2026-12-12', done: false });
    expect(r.progress.streak).toEqual(p.streak);
  });
});
