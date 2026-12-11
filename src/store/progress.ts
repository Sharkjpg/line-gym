// Local progress: lesson scores, streaks, drill stats. Stored as JSON in localStorage.

export interface LessonProgress {
  bestScore: number;
  bestGrade: string;
  lastScore: number;
  stepBest: number[];
  completions: number;
  lastCompletedAt: string;
}

export interface Progress {
  version: 1;
  lessons: Record<string, LessonProgress>;
  streak: { current: number; best: number; lastDay: string | null };
  practiceDays: string[]; // YYYY-MM-DD, most recent last (capped)
  drills: { rounds: number; sessions: number; bestAvg: number };
  totalStrokes: number;
}

const KEY = 'linegym.progress.v1';

export const emptyProgress = (): Progress => ({
  version: 1,
  lessons: {},
  streak: { current: 0, best: 0, lastDay: null },
  practiceDays: [],
  drills: { rounds: 0, sessions: 0, bestAvg: 0 },
  totalStrokes: 0,
});

export function loadProgress(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Progress {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw);
    return { ...emptyProgress(), ...p, streak: { ...emptyProgress().streak, ...p.streak }, drills: { ...emptyProgress().drills, ...p.drills } };
  } catch {
    return emptyProgress();
  }
}

export function saveProgress(p: Progress, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or unavailable */
  }
}

export function dayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

/** Record practice today and update the streak (pure; returns a new object). */
export function markPractice(p: Progress, today = dayKey()): Progress {
  const s = { ...p.streak };
  if (s.lastDay !== today) {
    const gap = s.lastDay ? daysBetween(s.lastDay, today) : Infinity;
    s.current = gap === 1 ? s.current + 1 : 1;
    s.lastDay = today;
    s.best = Math.max(s.best, s.current);
  }
  const days = p.practiceDays.includes(today) ? p.practiceDays : [...p.practiceDays, today].slice(-400);
  return { ...p, streak: s, practiceDays: days };
}

/** Streak as shown today: drops to 0 if the last practice day was before yesterday. */
export function liveStreak(p: Progress, today = dayKey()): number {
  if (!p.streak.lastDay) return 0;
  return daysBetween(p.streak.lastDay, today) <= 1 ? p.streak.current : 0;
}

export function recordLesson(p: Progress, lessonId: string, score: number, grade: string, stepScores: number[]): Progress {
  const prev = p.lessons[lessonId];
  const stepBest = stepScores.map((s, i) => Math.max(s, prev?.stepBest?.[i] ?? 0));
  const entry: LessonProgress = {
    bestScore: Math.max(score, prev?.bestScore ?? 0),
    bestGrade: !prev || score >= prev.bestScore ? grade : prev.bestGrade,
    lastScore: score,
    stepBest,
    completions: (prev?.completions ?? 0) + 1,
    lastCompletedAt: new Date().toISOString(),
  };
  return markPractice({ ...p, lessons: { ...p.lessons, [lessonId]: entry } });
}

export function recordDrillSession(p: Progress, rounds: number, avg: number | null): Progress {
  return markPractice({
    ...p,
    drills: {
      rounds: p.drills.rounds + rounds,
      sessions: p.drills.sessions + 1,
      bestAvg: avg == null ? p.drills.bestAvg : Math.max(p.drills.bestAvg, avg),
    },
  });
}
