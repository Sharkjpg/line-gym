// Curriculum loaded from /assets/lessons at build time (no runtime file access).
export interface LessonStep {
  title: string;
  tip: string;
  /** SVG path in the 1600 × 1000 document space. */
  path: string;
  tolerance?: number;
  /** Stage of a full drawing (sketch, block-in, ink, shading); shown on the lesson bar. */
  phase?: string;
  /** Tool picked automatically when the step starts (e.g. pencil to sketch, liner to ink). */
  tool?: 'liner' | 'pencil' | 'bluepen';
  /** Guides shown as already drawn (used by the weak-spot review to show a step's lead-up). */
  context?: string[];
}

export interface Lesson {
  order: number;
  id: string;
  category: string;
  title: string;
  difficulty: number;
  summary: string;
  steps: LessonStep[];
  /** Set on the daily weak-spot review: which lesson and step each review step came from. */
  review?: { lessonId: string; step: number }[];
}

const modules = import.meta.glob<Lesson>('../../assets/lessons/*.json', { eager: true, import: 'default' });

export const LESSONS: Lesson[] = Object.values(modules).sort((a, b) => a.order - b.order);

export const LESSON_CATEGORIES = Array.from(new Set(LESSONS.map((l) => l.category)));

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);

export const REVIEW_ID = 'daily-review';

/** Build the daily weak-spot review as a lesson whose steps come from other lessons. */
export function buildReviewLesson(items: { lessonId: string; step: number }[]): Lesson {
  const picked = items.map((it) => ({ it, l: lessonById(it.lessonId) })).filter((x) => x.l && x.l.steps[x.it.step]);
  return {
    order: -1,
    id: REVIEW_ID,
    category: 'Review',
    title: 'Weak-spot review',
    difficulty: 2,
    summary: 'The steps you scored lowest on, one at a time. Each step starts on a clean page with its lead-up shown in gray.',
    review: picked.map((x) => x.it),
    steps: picked.map(({ it, l }) => {
      const s = l!.steps[it.step];
      return { ...s, tip: `From ${l!.title}, step ${it.step + 1}. ${s.tip}`, context: l!.steps.slice(0, it.step).map((p) => p.path) };
    }),
  };
}
