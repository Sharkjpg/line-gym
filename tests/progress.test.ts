import { describe, it, expect } from 'vitest';
import { loadProgress, saveProgress } from '../src/store/progress';

// Progress exactly as Line Gym 1.0.0 saved it. Updates must keep loading it unchanged.
const V1_BLOB = JSON.stringify({
  version: 1,
  lessons: { 'straight-lines': { bestScore: 88, bestGrade: 'A', lastScore: 84, stepBest: [90, 86, 88], completions: 3, lastCompletedAt: '2026-12-10T20:00:00.000Z' } },
  streak: { current: 4, best: 6, lastDay: '2026-12-10' },
  practiceDays: ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'],
  drills: { rounds: 12, sessions: 2, bestAvg: 81 },
  totalStrokes: 540,
});

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('saved progress from earlier versions', () => {
  it('loads 1.0.0 progress with scores and streak intact', () => {
    const p = loadProgress(mem({ 'linegym.progress.v1': V1_BLOB }));
    expect(p.lessons['straight-lines']).toMatchObject({ bestScore: 88, completions: 3, stepBest: [90, 86, 88] });
    expect(p.streak).toEqual({ current: 4, best: 6, lastDay: '2026-12-10' });
    expect(p.practiceDays).toHaveLength(4);
    expect(p.drills.bestAvg).toBe(81);
    expect(p.totalStrokes).toBe(540);
  });

  it('keeps the same storage key, so an update reads the old data', () => {
    const s = mem();
    saveProgress(loadProgress(mem({ 'linegym.progress.v1': V1_BLOB })), s);
    expect([...s.m.keys()]).toEqual(['linegym.progress.v1']);
    expect(loadProgress(s).streak.current).toBe(4);
  });

  it('fills fields a newer version adds without dropping old ones', () => {
    const p = loadProgress(mem({ 'linegym.progress.v1': JSON.stringify({ version: 1, lessons: { a: { bestScore: 70 } }, streak: { current: 2 } }) }));
    expect(p.lessons.a).toMatchObject({ bestScore: 70 });
    expect(p.streak.current).toBe(2);
    expect(p.streak.best).toBe(0);
    expect(p.drills.rounds).toBe(0);
  });
});
