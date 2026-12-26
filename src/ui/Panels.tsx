import { useMemo } from 'react';
import { LESSONS, LESSON_CATEGORIES, Lesson, REVIEW_ID } from '../lessons';
import { RefItem, REF_CATEGORIES } from '../library';
import type { Progress } from '../store/progress';
import type { PerspectiveSettings } from '../store/settings';
import type { SavedSketch } from '../store/db';
import { DrillConfig, DrillTotals, drillAverage } from '../modes/useDrillRunner';
import type { DrillShape } from '../drills/generate';
import type { RefView, SheetLayers } from './Stage';
import { Icon } from './Icon';

// ───────────── shared ─────────────

export function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="px-3 py-3 border-b border-edge">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="label">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; fmt?: (n: number) => string }) {
  return (
    <label className="flex items-center gap-2 text-xs text-zinc-300">
      <span className="w-16 shrink-0">{label}</span>
      <input type="range" className="flex-1 min-w-0" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <span className="w-10 text-right tabular-nums text-muted">{fmt ? fmt(value) : value}</span>
    </label>
  );
}

function Toggle({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button title={title} className={'chip ' + (on ? 'chip-on' : '')} onClick={onClick}>
      {children}
    </button>
  );
}

const GuidePreview = ({ lesson, size = 64 }: { lesson: Lesson; size?: number }) => (
  <svg viewBox="0 0 1600 1000" width={size} height={(size * 10) / 16} className="shrink-0 rounded bg-canvas">
    {lesson.steps.map((s, i) => (
      <path key={i} d={s.path} fill="none" stroke={i === lesson.steps.length - 1 ? '#22d3ee' : '#71717a'} strokeWidth={14} strokeLinecap="round" />
    ))}
  </svg>
);

// ───────────── lessons ─────────────

export function LessonList({
  progress,
  activeId,
  onStart,
  weakCount,
  reviewSize,
  reviewToday,
}: {
  progress: Progress;
  activeId?: string;
  onStart: (id: string) => void;
  weakCount: number;
  reviewSize: number;
  reviewToday?: Progress['review'];
}) {
  const setSize = reviewSize;
  return (
    <div>
      <Section title="Daily review">
        <button
          className={'flex w-full items-center gap-2 rounded-lg p-2 text-left ring-1 transition ' + (setSize ? 'bg-[#16262b] ring-cyan/30 hover:ring-cyan/60' : 'ring-edge opacity-70')}
          onClick={() => onStart(REVIEW_ID)}
          disabled={!setSize}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan/15 text-cyan">
            <Icon name={reviewToday?.done ? 'check' : 'review'} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-zinc-100">Weak-spot review</div>
            <div className="text-[11px] text-muted">
              {!setSize
                ? 'Finish a lesson and your lowest-scoring steps show up here.'
                : reviewToday?.done
                  ? `Done today · ${reviewToday.score ?? 0}% average. Go again any time.`
                  : `${setSize} of your lowest-scoring steps · ${weakCount} under 85% in all`}
            </div>
          </div>
          {setSize > 0 && <Icon name="next" size={16} className="text-cyan" />}
        </button>
      </Section>
      {LESSON_CATEGORIES.map((cat) => (
        <Section key={cat} title={cat}>
          <div className="flex flex-col gap-1">
            {LESSONS.filter((l) => l.category === cat).map((l) => {
              const p = progress.lessons[l.id];
              return (
                <button
                  key={l.id}
                  onClick={() => onStart(l.id)}
                  className={'flex items-center gap-2 rounded-lg p-1.5 text-left transition hover:bg-[#1c1c22] ' + (activeId === l.id ? 'bg-[#16262b] ring-1 ring-cyan/40' : '')}
                >
                  <GuidePreview lesson={l} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] text-zinc-100">{l.title}</div>
                    <div className="text-[11px] text-muted">
                      {l.steps.length} steps · {'●'.repeat(l.difficulty)}
                      {'○'.repeat(3 - l.difficulty)}
                    </div>
                  </div>
                  {p && (
                    <span className={'rounded px-1.5 py-0.5 text-[11px] font-semibold ' + (p.bestScore >= 75 ? 'bg-cyan/15 text-cyan' : 'bg-amber/15 text-amber')} title={`Best ${p.bestScore}%`}>
                      {p.bestGrade}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}

export function LessonSteps({ lesson, stepIdx, stepScores, complete, onRestart, onExit }: { lesson: Lesson; stepIdx: number; stepScores: number[]; complete: boolean; onRestart: () => void; onExit: () => void }) {
  return (
    <Section
      title="Steps"
      right={
        <div className="flex gap-1">
          <button className="btn !py-0.5 !text-xs" onClick={onRestart}>
            <Icon name="retry" size={14} /> Restart
          </button>
          <button className="btn !py-0.5 !text-xs" onClick={onExit}>
            <Icon name="close" size={14} /> Lessons
          </button>
        </div>
      }
    >
      <div className="mb-2 text-sm font-medium text-zinc-100">{lesson.title}</div>
      <p className="mb-3 text-xs text-muted">{lesson.summary}</p>
      <ol className="flex flex-col gap-1">
        {lesson.steps.map((s, i) => {
          const done = complete || i < stepIdx;
          const active = !complete && i === stepIdx;
          return (
            <li key={i} className={'flex items-start gap-2 rounded-md px-2 py-1.5 text-xs ' + (active ? 'bg-[#0f2a30] text-cyan' : done ? 'text-zinc-400' : 'text-zinc-500')}>
              <span className={'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ' + (active ? 'bg-cyan text-black' : done ? 'bg-zinc-700 text-zinc-200' : 'ring-1 ring-zinc-700')}>{i + 1}</span>
              <span className="flex-1">{s.title}</span>
              {done && <span className={'tabular-nums ' + (stepScores[i] >= 75 ? 'text-cyan' : 'text-amber')}>{stepScores[i]}%</span>}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

// ───────────── library ─────────────

export function LibraryPanel({
  items,
  category,
  onCategory,
  activeId,
  onPick,
  onImport,
  onDeleteImport,
}: {
  items: RefItem[];
  category: string;
  onCategory: (c: string) => void;
  activeId?: string;
  onPick: (r: RefItem) => void;
  onImport: () => void;
  onDeleteImport: (id: string) => void;
}) {
  const cats = useMemo(() => ['All', ...REF_CATEGORIES, 'My Imports'], []);
  const shown = items.filter((r) => category === 'All' || r.category === category);
  return (
    <div>
      <Section
        title="Reference library"
        right={
          <button className="btn !py-0.5 !text-xs" onClick={onImport} title="Import an image (or drag & drop / Ctrl+V)">
            <Icon name="upload" size={14} /> Import
          </button>
        }
      >
        <div className="flex flex-wrap gap-1">
          {cats.map((c) => (
            <button key={c} className={'chip ' + (category === c ? 'chip-on' : '')} onClick={() => onCategory(c)}>
              {c} <span className="opacity-60">{c === 'All' ? items.length : items.filter((r) => r.category === c).length}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted">Drop an image anywhere, use Import, or press Ctrl+V to trace your own reference. → loads the next one.</p>
      </Section>
      <div className="grid grid-cols-2 gap-2 p-3">
        {shown.map((r) => (
          <div key={r.id} className={'group relative overflow-hidden rounded-lg bg-canvas ring-1 transition ' + (activeId === r.id ? 'ring-cyan' : 'ring-edge hover:ring-zinc-500')}>
            <button className="block w-full" onClick={() => onPick(r)} title={r.credit ? `${r.title}\n${r.credit}` : r.title}>
              <img src={r.url} alt={r.title} loading="lazy" draggable={false} className="aspect-[16/10] w-full object-contain p-1" />
              <div className="truncate px-1.5 pb-1 text-left text-[11px] text-zinc-300">{r.title}</div>
            </button>
            {r.kind === 'sheet' && <span className="absolute right-1 top-1 rounded bg-cyan/20 px-1 text-[9px] text-cyan">SVG</span>}
            {r.kind === 'import' && (
              <button className="absolute right-1 top-1 hidden rounded bg-black/70 p-0.5 text-zinc-300 group-hover:block" title="Remove import" onClick={() => onDeleteImport(r.id)}>
                <Icon name="close" size={12} />
              </button>
            )}
          </div>
        ))}
        {shown.length === 0 && <p className="col-span-2 text-xs text-muted">Nothing here yet.</p>}
      </div>
    </div>
  );
}

export function ReferencePanel({
  title,
  credit,
  view,
  onView,
  isSheet,
  sheetLayers,
  onSheetLayers,
  onClose,
}: {
  title: string;
  credit?: string;
  view: RefView;
  onView: (v: RefView) => void;
  isSheet: boolean;
  sheetLayers: SheetLayers;
  onSheetLayers: (s: SheetLayers) => void;
  onClose: () => void;
}) {
  const set = (patch: Partial<RefView>) => onView({ ...view, ...patch });
  return (
    <Section
      title="Reference layer"
      right={
        <button className="btn !p-0.5" title="Remove reference" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      }
    >
      <div className="mb-2 truncate text-xs text-zinc-200" title={title}>
        {title}
      </div>
      {credit && <div className="-mt-1 mb-2 truncate text-[10px] text-muted">{credit}</div>}
      <div className="flex flex-col gap-1.5">
        <Slider label="Opacity" value={view.opacity} min={0.05} max={1} step={0.05} onChange={(n) => set({ opacity: n })} fmt={(n) => Math.round(n * 100) + '%'} />
        <Slider label="Scale" value={view.scale} min={0.2} max={4} step={0.05} onChange={(n) => set({ scale: n })} fmt={(n) => n.toFixed(2) + '×'} />
        <Slider label="Pan X" value={view.x} min={-1200} max={1200} step={5} onChange={(n) => set({ x: n })} fmt={(n) => String(Math.round(n))} />
        <Slider label="Pan Y" value={view.y} min={-800} max={800} step={5} onChange={(n) => set({ y: n })} fmt={(n) => String(Math.round(n))} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <Toggle on={view.flip} onClick={() => set({ flip: !view.flip })} title="Flip horizontally">
          Flip H
        </Toggle>
        <Toggle on={view.gray} onClick={() => set({ gray: !view.gray })}>
          Grayscale
        </Toggle>
        <Toggle on={view.contrast} onClick={() => set({ contrast: !view.contrast })}>
          High contrast
        </Toggle>
        <Toggle on={view.invert} onClick={() => set({ invert: !view.invert })} title="Invert: dark photo on the dark canvas">
          Invert
        </Toggle>
        <button className="chip" onClick={() => set({ scale: 1, x: 0, y: 0, flip: false })}>
          Reset view
        </button>
      </div>
      {isSheet && (
        <div className="mt-3">
          <div className="label mb-1">Sheet layers</div>
          <div className="flex flex-wrap gap-1">
            {(['construction', 'forms', 'contour'] as const).map((k) => (
              <Toggle key={k} on={sheetLayers[k]} onClick={() => onSheetLayers({ ...sheetLayers, [k]: !sheetLayers[k] })}>
                {k[0].toUpperCase() + k.slice(1)}
              </Toggle>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

// ───────────── layers ─────────────

export function LayersPanel({
  vis,
  onVis,
  constructionOpacity,
  onConstructionOpacity,
  hasRef,
  active,
  onActive,
}: {
  vis: { reference: boolean; construction: boolean; ink: boolean };
  onVis: (v: { reference: boolean; construction: boolean; ink: boolean }) => void;
  constructionOpacity: number;
  onConstructionOpacity: (n: number) => void;
  hasRef: boolean;
  active: 'construction' | 'ink';
  onActive: (l: 'construction' | 'ink') => void;
}) {
  const row = (key: 'reference' | 'construction' | 'ink', label: string, note: string) => (
    <div className={'flex items-center gap-2 rounded-md px-2 py-1.5 ' + (active === key ? 'bg-[#0f2a30]' : '')}>
      <button className="text-zinc-400 hover:text-white" title={vis[key] ? 'Hide' : 'Show'} onClick={() => onVis({ ...vis, [key]: !vis[key] })}>
        <Icon name={vis[key] ? 'eye' : 'eyeOff'} size={16} />
      </button>
      <button className="flex-1 text-left text-xs" disabled={key === 'reference'} onClick={() => key !== 'reference' && onActive(key)}>
        <span className={active === key ? 'text-cyan' : 'text-zinc-200'}>{label}</span>
        <span className="ml-1 text-[10px] text-muted">{note}</span>
      </button>
    </div>
  );
  return (
    <Section title="Layers">
      {row('ink', 'Final ink', '')}
      {row('construction', 'Construction', '')}
      {row('reference', 'Reference / guide', hasRef ? 'locked' : 'empty · locked')}
      <div className="mt-2">
        <Slider label="Constr. α" value={constructionOpacity} min={0.1} max={1} step={0.05} onChange={onConstructionOpacity} fmt={(n) => Math.round(n * 100) + '%'} />
      </div>
    </Section>
  );
}

// ───────────── drills ─────────────

const SHAPES: { id: DrillShape; label: string }[] = [
  { id: 'lines', label: 'Lines' },
  { id: 'circles', label: 'Circles' },
  { id: 'scurves', label: 'S-curves' },
  { id: 'boxes', label: 'Rotating boxes' },
];

// Drill setup controls plus the session summary: round count, average and recent thumbnails.
export function DrillPanel({ config, onConfig, running, onStart, onStop, rounds, totals }: { config: DrillConfig; onConfig: (c: DrillConfig) => void; running: boolean; onStart: () => void; onStop: () => void; rounds: { title: string; score: number | null; thumb: string | null }[]; totals: DrillTotals }) {
  // Heading figures cover the whole session; `rounds` holds only the latest thumbnails.
  const avg = drillAverage(totals);
  return (
    <div>
      <Section title="Timed warmup">
        <div className="label mb-1">Source</div>
        <div className="mb-3 flex gap-1">
          <Toggle on={config.source === 'geometry'} onClick={() => onConfig({ ...config, source: 'geometry' })}>
            Geometry drills
          </Toggle>
          <Toggle on={config.source === 'references'} onClick={() => onConfig({ ...config, source: 'references' })}>
            Reference library
          </Toggle>
        </div>
        {config.source === 'geometry' ? (
          <>
            <div className="label mb-1">Shapes</div>
            <div className="mb-3 flex flex-wrap gap-1">
              {SHAPES.map((s) => {
                const on = config.shapes.includes(s.id);
                return (
                  <Toggle
                    key={s.id}
                    on={on}
                    onClick={() => {
                      const next = on ? config.shapes.filter((x) => x !== s.id) : [...config.shapes, s.id];
                      if (next.length) onConfig({ ...config, shapes: next });
                    }}
                  >
                    {s.label}
                  </Toggle>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="label mb-1">Category</div>
            <div className="mb-3 flex flex-wrap gap-1">
              {['All', ...REF_CATEGORIES, 'My Imports'].map((c) => (
                <Toggle key={c} on={config.category === c} onClick={() => onConfig({ ...config, category: c })}>
                  {c}
                </Toggle>
              ))}
            </div>
          </>
        )}
        <div className="label mb-1">Time per round</div>
        <div className="mb-3 flex gap-1">
          {[30, 60, 120, 300].map((s) => (
            <Toggle key={s} on={config.seconds === s} onClick={() => onConfig({ ...config, seconds: s })}>
              {s < 60 ? `${s}s` : `${s / 60}m`}
            </Toggle>
          ))}
        </div>
        {running ? (
          <button className="btn w-full !bg-[#2a1414] !text-red-300" onClick={onStop}>
            <Icon name="close" /> End session
          </button>
        ) : (
          <button className="btn btn-primary w-full" onClick={onStart}>
            <Icon name="play" /> Start warmup
          </button>
        )}
      </Section>
      {rounds.length > 0 && (
        <Section title={`This session · ${totals.count} rounds`} right={avg != null ? <span className="text-xs text-cyan">avg {avg}%</span> : undefined}>
          <div className="grid grid-cols-3 gap-1.5">
            {rounds.map((r, i) => (
              <div key={i} className="relative overflow-hidden rounded bg-canvas ring-1 ring-edge">
                {r.thumb ? <img src={r.thumb} alt="" className="w-full" /> : <div className="aspect-[16/10] w-full" />}
                {r.score != null && <span className={'absolute bottom-0.5 right-1 text-[10px] tabular-nums ' + (r.score >= 75 ? 'text-cyan' : 'text-amber')}>{r.score}%</span>}
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

// ───────────── free draw / sketchbook ─────────────

export function SketchbookPanel({
  sketches,
  onOpen,
  onDelete,
  onNew,
  onReplay,
  urls,
}: {
  sketches: SavedSketch[];
  urls: Record<string, string>;
  onOpen: (s: SavedSketch) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
  onReplay: (s: SavedSketch) => void;
}) {
  return (
    <div>
      <Section
        title="Sketchbook"
        right={
          <button className="btn !py-0.5 !text-xs" onClick={onNew}>
            <Icon name="plus" size={14} /> New page
          </button>
        }
      >
        <p className="text-[11px] text-muted">Saved sketches stay on this computer. Click one to trace over it as a reference.</p>
      </Section>
      <div className="grid grid-cols-2 gap-2 p-3">
        {sketches.map((s) => (
          <div key={s.id} className="group relative overflow-hidden rounded-lg bg-canvas ring-1 ring-edge hover:ring-zinc-500">
            <button className="block w-full" onClick={() => onOpen(s)}>
              <img src={urls[s.id]} alt={s.name} className="aspect-[16/10] w-full object-contain" />
              <div className="truncate px-1.5 pb-1 text-left text-[11px] text-zinc-300">{s.name}</div>
            </button>
            <button className="absolute right-1 top-1 hidden rounded bg-black/70 p-0.5 text-zinc-300 group-hover:block" title="Delete" onClick={() => onDelete(s.id)}>
              <Icon name="close" size={12} />
            </button>
            {!!s.timelapse?.length && (
              <button className="absolute left-1 top-1 rounded bg-black/70 p-0.5 text-cyan" title="Play timelapse" onClick={() => onReplay(s)}>
                <Icon name="film" size={14} />
              </button>
            )}
          </div>
        ))}
        {sketches.length === 0 && <p className="col-span-2 text-xs text-muted">No saved sketches yet. Use the save button in the toolbar.</p>}
      </div>
    </div>
  );
}

// ───────────── perspective ruler ─────────────

export function PerspectivePanel({
  value,
  onChange,
  onCount,
  onReset,
}: {
  value: PerspectiveSettings;
  onChange: (patch: Partial<PerspectiveSettings>) => void;
  onCount: (n: 1 | 2 | 3) => void;
  onReset: () => void;
}) {
  return (
    <Section
      title="Perspective ruler"
      right={
        <Toggle on={value.on} onClick={() => onChange({ on: !value.on })} title="Perspective ruler (P)">
          {value.on ? 'On' : 'Off'}
        </Toggle>
      }
    >
      <div className="flex flex-wrap items-center gap-1">
        {([1, 2, 3] as const).map((n) => (
          <Toggle key={n} on={value.on && value.count === n} onClick={() => onCount(n)} title={`${n}-point perspective`}>
            {n}-point
          </Toggle>
        ))}
        <button className="chip" onClick={onReset} title="Put the vanishing points back in their starting places">
          Reset points
        </button>
      </div>
      {value.on && (
        <>
          <div className="mt-2 flex flex-wrap gap-1">
            <Toggle on={!value.always} onClick={() => onChange({ always: false })} title="Lines snap only while you hold Shift">
              Snap with Shift
            </Toggle>
            <Toggle on={value.always} onClick={() => onChange({ always: true })} title="Every pen stroke snaps">
              Always snap
            </Toggle>
            <Toggle on={value.showGrid} onClick={() => onChange({ showGrid: !value.showGrid })}>
              Guide lines
            </Toggle>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Drag the numbered points to place them. {value.always ? 'Each stroke' : 'While Shift is held, a stroke'} locks to the line toward the vanishing point it heads for
            {value.count === 1 ? ', or to a flat or upright line' : value.count === 2 ? ', or to an upright line' : ''}.
          </p>
        </>
      )}
    </Section>
  );
}
