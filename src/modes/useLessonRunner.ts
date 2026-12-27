import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawingEngine } from '../engine/DrawingEngine';
import { Lesson, lessonById } from '../lessons';
import { gradeFor, lessonScore, scoreStrokes, StrokeScore } from '../scoring/accuracy';
import { driftHint } from '../scoring/drift';
import { missedHint, missedSegments } from '../scoring/missed';
import { sampleSvgPathDom, Point } from '../scoring/path';
import { Progress, recordLesson, recordReview } from '../store/progress';
import type { Guides } from '../ui/Stage';

export type StepStatus = 'drawing' | 'passed' | 'failed';

/** A step's score plus its drift and missed-part hints (null: none) and missed guide stretches. One object, so clearing the score clears all. */
export type StepScore = StrokeScore & { hint: string | null; missed: string | null; segments: Point[][] };

export interface LessonRun {
  lesson: Lesson | null;
  stepIdx: number;
  status: StepStatus;
  current: StepScore | null;
  stepBest: number[];
  complete: null | { score: number; grade: string; stepScores: number[]; newBest: boolean };
}

export function scoreEngineStrokes(engine: DrawingEngine, since: number, target: Point[][], tolerance?: number): StrokeScore | null {
  const strokes = engine.strokesSince(since).map((s) => s.points.map((p) => ({ x: p.x, y: p.y })));
  if (strokes.length === 0) return null;
  return scoreStrokes(target, strokes, { tolerance });
}

export function useLessonRunner(opts: {
  engine: () => DrawingEngine | null;
  progress: Progress;
  setProgress: (p: Progress) => void;
  autoAdvance: boolean;
  setGuides: (g: Guides) => void;
  /** Also draw every step's path faintly behind the guides, to help with placement. */
  showGhost?: boolean;
  /** Called when a step names a tool, so sketch steps start on the pencil and ink steps on the liner. */
  onStepTool?: (tool: NonNullable<Lesson['steps'][number]['tool']>) => void;
}) {
  const { engine, setGuides } = opts;
  const [run, setRun] = useState<LessonRun>({ lesson: null, stepIdx: 0, status: 'drawing', current: null, stepBest: [], complete: null });
  const stepStart = useRef(0);
  const advanceTimer = useRef<number | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const targets = useMemo(() => run.lesson?.steps.map((s) => sampleSvgPathDom(s.path, 6)) ?? [], [run.lesson]);

  const clearTimer = () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };

  // Keep guides in sync with the step.
  useEffect(() => {
    const l = run.lesson;
    if (!l) return;
    const step = l.steps[run.stepIdx];
    if (run.complete) setGuides({ done: l.review ? [] : l.steps.map((s) => s.path) });
    // A step is still in progress: show its guide, earlier or context strokes, and the ghost if wanted.
    else {
      // Review steps come from different drawings, so they have no single finished picture to preview.
      // The key is left out entirely when off, so the guides look as they did without the option.
      const ghost = !l.review && opts.showGhost ? { ghost: l.steps.map((s) => s.path).join(' ') } : {};
      setGuides({ active: step.path, done: step.context ?? l.steps.slice(0, run.stepIdx).map((s) => s.path), ...ghost });
    }
    // showGhost is a dependency so ticking the box redraws the current step at once.
  }, [run.lesson, run.stepIdx, run.complete, setGuides, opts.showGhost]);

  // Switch to the step's tool when a step names one.
  useEffect(() => {
    const t = run.lesson && !run.complete ? run.lesson.steps[run.stepIdx]?.tool : undefined;
    if (t) optsRef.current.onStepTool?.(t);
  }, [run.lesson, run.stepIdx, run.complete]);

  const start = useCallback(
    (idOrLesson: string | Lesson) => {
      clearTimer();
      const lesson = typeof idOrLesson === 'string' ? lessonById(idOrLesson) : idOrLesson;
      if (!lesson || lesson.steps.length === 0) return;
      const e = engine();
      e?.reset();
      stepStart.current = e?.nextStrokeId() ?? 0;
      setRun({ lesson, stepIdx: 0, status: 'drawing', current: null, stepBest: lesson.steps.map(() => 0), complete: null });
    },
    [engine]
  );

  const exit = useCallback(() => {
    clearTimer();
    setRun({ lesson: null, stepIdx: 0, status: 'drawing', current: null, stepBest: [], complete: null });
    setGuides({ done: [] });
  }, [setGuides]);

  const evaluate = useCallback(
    (final: boolean): StepScore | null => {
      const r = runRef.current;
      const e = engine();
      if (!r.lesson || r.complete || !e) return null;
      const step = r.lesson.steps[r.stepIdx];
      const scored = scoreEngineStrokes(e, stepStart.current, targets[r.stepIdx], step.tolerance);
      // The view is read once, at scoring time, and both texts are stored, so turning the canvas later leaves them as shown.
      const view = e.screenTransform();
      const s = scored && { ...scored, hint: driftHint(scored.samples.ink, scored.samples.guide, view), missed: missedHint(scored.samples.ink, scored.samples.guide, step.tolerance, view),
        // Uses the per-subpath targets, because samples.guide is one flat list without subpath boundaries.
        segments: missedSegments(scored.samples.ink, targets[r.stepIdx], step.tolerance) };
      setRun((prev) => {
        if (prev.lesson !== r.lesson || prev.stepIdx !== r.stepIdx) return prev;
        const status: StepStatus = s?.passed ? 'passed' : final && s ? 'failed' : 'drawing';
        return { ...prev, current: s, status };
      });
      return s;
    },
    [engine, targets]
  );

  const finishLesson = useCallback((stepScores: number[]) => {
    const r = runRef.current;
    if (!r.lesson) return;
    const score = lessonScore(stepScores);
    const grade = gradeFor(score);
    const o = optsRef.current;
    if (r.lesson.review) {
      // The review updates the lessons its steps came from, not a lesson of its own.
      o.setProgress(recordReview(o.progress, r.lesson.review, stepScores));
      setRun((prev) => ({ ...prev, stepBest: stepScores, complete: { score, grade, stepScores, newBest: false } }));
      return;
    }
    const prevBest = o.progress.lessons[r.lesson.id]?.bestScore ?? -1;
    o.setProgress(recordLesson(o.progress, r.lesson.id, score, grade, stepScores));
    setRun((prev) => ({ ...prev, stepBest: stepScores, complete: { score, grade, stepScores, newBest: score > prevBest } }));
  }, []);

  const advance = useCallback(() => {
    clearTimer();
    const r = runRef.current;
    if (!r.lesson || r.complete) return;
    // The step's score is what is on the paper when you move on (undone ink doesn't count).
    const scores = [...r.stepBest];
    scores[r.stepIdx] = r.current?.score ?? 0;
    if (r.stepIdx >= r.lesson.steps.length - 1) {
      finishLesson(scores);
      return;
    }
    const e = engine();
    // Review steps come from different drawings, so each starts on a clean page.
    if (r.lesson.review) e?.reset();
    stepStart.current = e?.nextStrokeId() ?? 0;
    setRun((prev) => ({ ...prev, stepBest: scores, stepIdx: prev.stepIdx + 1, status: 'drawing', current: null }));
  }, [engine, finishLesson]);

  /** Right Arrow / Next: check the step, advance if it passed. */
  const next = useCallback(() => {
    const r = runRef.current;
    if (!r.lesson) return;
    if (r.complete) return;
    if (r.status === 'passed') return advance();
    const s = evaluate(true);
    if (s?.passed) {
      runRef.current = { ...runRef.current, current: s, status: 'passed' };
      advance();
    }
  }, [advance, evaluate]);

  const skip = useCallback(() => advance(), [advance]);

  const retryStep = useCallback(() => {
    clearTimer();
    const e = engine();
    if (!e) return;
    // Undo everything drawn in this step.
    while (e.canUndo() && e.strokesSince(stepStart.current).length > 0) e.undo();
    stepStart.current = e.nextStrokeId();
    setRun((prev) => ({ ...prev, status: 'drawing', current: null }));
  }, [engine]);

  const onStroke = useCallback(() => {
    const r = runRef.current;
    if (!r.lesson || r.complete) return;
    clearTimer();
    const s = evaluate(false);
    if (s?.passed && s.coverage > 0.9 && optsRef.current.autoAdvance) {
      advanceTimer.current = window.setTimeout(advance, 900);
    }
  }, [advance, evaluate]);

  /** Cancels a pending auto-advance and drops the missed stretches once a new stroke is under way; score and hints stay until that stroke is scored. */
  const onDrawing = useCallback(() => {
    // The step must not change mid-stroke. This comes before the early return because a near-complete pass has nothing marked; onStroke reschedules.
    clearTimer();
    // Runs on every pen sample, so skip the state update when nothing is marked.
    if (!runRef.current.current?.segments.length) return;
    setRun((prev) => (prev.current ? { ...prev, current: { ...prev.current, segments: [] } } : prev));
  }, []);

  /** Re-score after undo/redo so the HUD stays honest. */
  const onHistory = useCallback(() => {
    const r = runRef.current;
    if (!r.lesson || r.complete) return;
    clearTimer();
    evaluate(false);
  }, [evaluate]);

  useEffect(() => clearTimer, []);

  return { run, start, exit, next, skip, retryStep, onStroke, onDrawing, onHistory };
}
