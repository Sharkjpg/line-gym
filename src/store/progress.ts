// Local progress: lesson scores, streaks, drill stats. Stored as JSON in localStorage.

export interface LessonProgress {
  bestScore: number;
  bestGrade: string;
  lastScore: number;
  stepBest: number[];
  /** Scores from the most recent attempt at each step (added in 1.2; absent in older data). */
  stepLast?: number[];
  completions: number;
  lastCompletedAt: string;
}

/** One step of one lesson, as picked for the daily weak-spot review. */
export interface ReviewItem {
  lessonId: string;
  step: number;
}

export interface Progress {
  version: 1;
  lessons: Record<string, LessonProgress>;
  streak: { current: number; best: number; lastDay: string | null };
  practiceDays: string[]; // YYYY-MM-DD, most recent last (capped)
  drills: { rounds: number; sessions: number; bestAvg: number };
  totalStrokes: number;
  /** Today's weak-spot review (added in 1.2; absent in older data). */
  review?: { day: string; items: ReviewItem[]; done: boolean; score?: number };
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
    stepLast: [...stepScores],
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

// ───────────── weak-spot review ─────────────

/** Steps scoring below this still count as weak spots. */
export const WEAK_BELOW = 85;
export const REVIEW_SIZE = 5;

export interface WeakSpot extends ReviewItem {
  score: number;
}

type LessonShape = { id: string; steps: unknown[] };

/**
 * Steps you scored lowest on, weakest first. Uses your most recent attempt at
 * each step where known (1.2+), otherwise your best score (1.0 / 1.1 data).
 */
export function weakSpots(p: Progress, lessons: LessonShape[]): WeakSpot[] {
  const out: (WeakSpot & { order: number })[] = [];
  lessons.forEach((l, order) => {
    const lp = p.lessons[l.id];
    if (!lp) return;
    const scores = lp.stepLast ?? lp.stepBest;
    if (!Array.isArray(scores) || scores.length === 0) return;
    for (let i = 0; i < l.steps.length; i++) {
      const s = typeof scores[i] === 'number' ? scores[i] : 0;
      if (s < WEAK_BELOW) out.push({ lessonId: l.id, step: i, score: s, order });
    }
  });
  out.sort((a, b) => a.score - b.score || a.order - b.order || a.step - b.step);
  return out.map(({ lessonId, step, score }) => ({ lessonId, step, score }));
}

/**
 * Pick up to `size` weakest steps. At most two come from any one lesson so the set
 * stays varied; if that leaves room, the next weakest steps fill it.
 */
export function pickReview(spots: WeakSpot[], size = REVIEW_SIZE): ReviewItem[] {
  const per: Record<string, number> = {};
  const picked = new Set<WeakSpot>();
  for (const s of spots) {
    if (picked.size >= size) break;
    if ((per[s.lessonId] ?? 0) >= 2) continue;
    per[s.lessonId] = (per[s.lessonId] ?? 0) + 1;
    picked.add(s);
  }
  for (const s of spots) {
    if (picked.size >= size) break;
    picked.add(s);
  }
  return spots.filter((s) => picked.has(s)).map((s) => ({ lessonId: s.lessonId, step: s.step }));
}

/** Today's review set. It is picked once per day and kept, so the set doesn't shift while you work on it. */
export function dailyReview(p: Progress, lessons: LessonShape[], today = dayKey()): { progress: Progress; items: ReviewItem[] } {
  const valid = (r: ReviewItem) => lessons.some((l) => l.id === r.lessonId && r.step < l.steps.length);
  if (p.review && p.review.day === today && p.review.items.length && p.review.items.every(valid)) return { progress: p, items: p.review.items };
  const items = pickReview(weakSpots(p, lessons));
  if (!items.length) return { progress: p, items };
  return { progress: { ...p, review: { day: today, items, done: false } }, items };
}

/** Store review results: each step's best and latest score in its lesson, today's review as done, and the streak. */
export function recordReview(p: Progress, items: ReviewItem[], scores: number[], today = dayKey()): Progress {
  const lessons = { ...p.lessons };
  items.forEach((it, k) => {
    const prev = lessons[it.lessonId];
    if (!prev) return;
    const s = scores[k] ?? 0;
    const stepBest = [...(prev.stepBest ?? [])];
    const stepLast = [...(prev.stepLast ?? prev.stepBest ?? [])];
    stepBest[it.step] = Math.max(s, stepBest[it.step] ?? 0);
    stepLast[it.step] = s;
    lessons[it.lessonId] = { ...prev, stepBest, stepLast };
  });
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  return markPractice({ ...p, lessons, review: { day: today, items, done: true, score: avg } }, today);
}
