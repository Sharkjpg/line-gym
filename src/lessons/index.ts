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
}

export interface Lesson {
  order: number;
  id: string;
  category: string;
  title: string;
  difficulty: number;
  summary: string;
  steps: LessonStep[];
}

const modules = import.meta.glob<Lesson>('../../assets/lessons/*.json', { eager: true, import: 'default' });

export const LESSONS: Lesson[] = Object.values(modules).sort((a, b) => a.order - b.order);

export const LESSON_CATEGORIES = Array.from(new Set(LESSONS.map((l) => l.category)));

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
