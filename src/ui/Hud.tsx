import type { Lesson } from '../lessons';
import type { StrokeScore } from '../scoring/accuracy';
import { PASS_THRESHOLD } from '../scoring/accuracy';
import type { StepStatus } from '../modes/useLessonRunner';
import { Icon } from './Icon';

export function LessonHud({
  lesson,
  stepIdx,
  status,
  current,
  hint,
  onNext,
  onRetry,
  onSkip,
}: {
  lesson: Lesson;
  stepIdx: number;
  status: StepStatus;
  current: StrokeScore | null;
  /** Direction to correct. Null hides the line: no hint to show. */
  hint?: string | null;
  onNext: () => void;
  onRetry: () => void;
  onSkip: () => void;
}) {
  const step = lesson.steps[stepIdx];
  const tone = status === 'passed' ? 'text-cyan' : status === 'failed' ? 'text-amber' : 'text-zinc-200';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center px-2">
      <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-edge bg-panel/95 px-4 py-2.5 shadow-2xl backdrop-blur">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span>
              Step {stepIdx + 1} / {lesson.steps.length}
            </span>
            <div className="flex gap-0.5">
              {lesson.steps.map((_, i) => (
                <span key={i} className={'h-1 rounded-full ' + (lesson.steps.length > 8 ? 'w-2 ' : 'w-4 ') + (i < stepIdx ? 'bg-zinc-500' : i === stepIdx ? 'bg-cyan' : 'bg-zinc-800')} />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
            {step.phase && <span className="rounded bg-cyan/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan">{step.phase}</span>}
            <span>{step.title}</span>
          </div>
          <div className="text-xs text-zinc-400">{step.tip}</div>
          {hint && <div className="text-xs text-amber">{hint}</div>}
        </div>
        <div className={'w-24 text-center ' + tone} title={current ? `Average error ${current.avgError.toFixed(1)}px · coverage ${Math.round(current.coverage * 100)}%` : 'Trace the dashed cyan guide'}>
          <div className="text-2xl font-semibold tabular-nums">{current ? `${current.score}%` : '--'}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted">
            {status === 'passed' ? 'passed' : status === 'failed' ? `need ${PASS_THRESHOLD}%` : current ? `${Math.round(current.coverage * 100)}% traced` : 'accuracy'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button className="btn" title="Clear this step's strokes" onClick={onRetry}>
            <Icon name="retry" size={16} /> Retry
          </button>
          <button className="btn" title="Move on without passing" onClick={onSkip}>
            Skip
          </button>
          <button className="btn btn-primary" title="Check / next step (→)" onClick={onNext}>
            {status === 'passed' ? 'Next' : 'Check'} <Icon name="next" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function LessonComplete({
  lesson,
  score,
  grade,
  stepScores,
  newBest,
  onRetry,
  onNextLesson,
  onSave,
  hasNext,
}: {
  lesson: Lesson;
  score: number;
  grade: string;
  stepScores: number[];
  newBest: boolean;
  onRetry: () => void;
  onNextLesson: () => void;
  onSave: () => void;
  hasNext: boolean;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center px-2">
      <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-4 rounded-xl border border-cyan/30 bg-panel/95 px-4 py-3 shadow-2xl backdrop-blur">
        <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-cyan/15 text-3xl font-bold text-cyan">{grade}</div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-zinc-100">
            {lesson.title} complete · {score}%{newBest && <span className="ml-2 rounded bg-amber/20 px-1.5 py-0.5 text-[10px] text-amber">new best</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {stepScores.map((s, i) => (
              <span key={i} className={'rounded px-1.5 py-0.5 text-[11px] tabular-nums ' + (s >= PASS_THRESHOLD ? 'bg-cyan/10 text-cyan' : 'bg-amber/10 text-amber')}>
                {i + 1}: {s}%
              </span>
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          <button className="btn" onClick={onSave}>
            <Icon name="save" size={16} /> Save
          </button>
          <button className="btn" onClick={onRetry}>
            <Icon name="retry" size={16} /> Again
          </button>
          {hasNext && (
            <button className="btn btn-primary" onClick={onNextLesson}>
              Next lesson <Icon name="next" size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function DrillHud({
  running,
  paused,
  remaining,
  total,
  title,
  score,
  // The hint line (drift or missed part) and its round's score are passed separately from the live `score` above.
  hint,
  lastRoundScore,
  // Coaching advice for the shape being drawn; optional so callers may leave it out.
  tip,
  onPause,
  onSkip,
  onStart,
}: {
  running: boolean;
  paused: boolean;
  remaining: number;
  total: number;
  title: string;
  score: number | null;
  /** Drift or missed-part line of the last completed round; null hides it. */
  hint: string | null;
  /** Score of that round, shown with the line since `score` belongs to the round in progress. */
  lastRoundScore: number | null;
  /** Coaching tip of the active geometry shape; absent or null hides it. */
  tip?: string | null;
  onPause: () => void;
  onSkip: () => void;
  onStart: () => void;
}) {
  const frac = running ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const secs = Math.ceil(remaining / 1000);
  return (
    <>
      <div className="absolute inset-x-0 top-0 z-20 h-1 bg-zinc-900">
        <div className={'h-full transition-[width] duration-150 ease-linear ' + (frac < 0.15 ? 'bg-amber' : 'bg-cyan/70')} style={{ width: `${frac * 100}%` }} />
      </div>
      <div className="pointer-events-none absolute right-3 top-3 z-20 flex flex-col items-end gap-1">
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-edge bg-panel/90 px-3 py-1.5 backdrop-blur">
          {running ? (
            <>
              <span className="max-w-[12rem] truncate text-xs text-zinc-300">{title}</span>
              {score != null && <span className={'text-sm font-semibold tabular-nums ' + (score >= PASS_THRESHOLD ? 'text-cyan' : 'text-amber')}>{score}%</span>}
              <span className="w-12 text-right text-sm tabular-nums text-zinc-100">
                {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
              </span>
              <button className="btn !p-1" title={paused ? 'Resume' : 'Pause'} onClick={onPause}>
                <Icon name={paused ? 'play' : 'pause'} size={16} />
              </button>
              <button className="btn !p-1" title="Skip (→)" onClick={onSkip}>
                <Icon name="skip" size={16} />
              </button>
            </>
          ) : (
            <button className="btn btn-primary !py-1" onClick={onStart}>
              <Icon name="play" size={16} /> Start warmup
            </button>
          )}
        </div>
        {/*
          * Coaching tip for the active drill: a second row under the timer controls, right-aligned by the parent column.
          * Shown only during a running session, so advice never lingers after the drill ends. The width cap wraps long tips.
          */}
        {running && tip && <div className="max-w-xs rounded-lg border border-edge bg-panel/90 px-3 py-1 text-right text-xs text-zinc-400 backdrop-blur">{tip}</div>}
        {/*
          * Renders only when a completed round left a hint line, as a row under the controls and any tip.
          * Outlasts the round it describes (and the session), in the lesson hint's text style.
          */}
        {hint && (
          <div className="rounded-lg border border-edge bg-panel/90 px-3 py-1 text-xs text-amber backdrop-blur">
            Last round {lastRoundScore}%: {hint}
          </div>
        )}
      </div>
    </>
  );
}
