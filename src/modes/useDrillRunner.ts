import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingEngine } from '../engine/DrawingEngine';
import { DrillShape, DrillTarget, generateDrill } from '../drills/generate';
import type { RefItem } from '../library';
import { driftHint, toScreenOffset } from '../scoring/drift';
import { missedHint, shownHint } from '../scoring/missed';
import { Point, sampleSvgPathDom } from '../scoring/path';
import { Progress, recordDrillSession } from '../store/progress';
import type { Guides } from '../ui/Stage';
import { scoreEngineStrokes } from './useLessonRunner';

export type DrillSource = 'geometry' | 'references';

export interface DrillConfig {
  source: DrillSource;
  shapes: DrillShape[];
  category: string; // 'All' or a category
  seconds: number;
}

export interface DrillRound {
  index: number;
  title: string;
  score: number | null;
  thumb: string | null;
}

/** Whole-session aggregates, kept apart from the capped thumbnail history. */
export interface DrillTotals {
  count: number; // every completed round
  scored: number; // rounds with a non-null score
  sum: number; // sum of those scores
}

const EMPTY_TOTALS: DrillTotals = { count: 0, scored: 0, sum: 0 };

/** Rounded mean over scored rounds only; null when nothing was scored. */
export const drillAverage = (t: DrillTotals) => (t.scored ? Math.round(t.sum / t.scored) : null);

// The side words that can end a missedHint line, in opposite pairs: left/right, then top/bottom (corners say upper/lower).
const OPPOSITE_SIDES = [[/ left$/, / right$/], [/ (top|upper \w+)$/, / (bottom|lower \w+)$/]];
/** missedHint for a drill round; null when a guide of several shapes (a box) also has a gap opposite the named side. */
function drillMissedHint(ink: Point[], guide: Point[], view: { rot: number; flip: boolean }, shapes: number): string | null {
  const line = missedHint(ink, guide, undefined, view);
  // A single shape keeps the lesson step behaviour, and there is nothing to check without a line.
  if (!line || shapes < 2) return line;
  // Sides are judged as seen on screen, like the line itself.
  const seen = guide.map((p) => toScreenOffset(p.x, p.y, view));
  const misleading = OPPOSITE_SIDES.some(([low, high], axis) => {
    // Only an axis the line names can mislead.
    if (!low.test(line) && !high.test(line)) return false;
    const values = seen.map((p) => (axis === 0 ? p.dx : p.dy));
    const mid = (Math.min(...values) + Math.max(...values)) / 2;
    // Counting one half as traced leaves only the other half's gaps (-1 low, 1 high) for missedHint to judge.
    const gapsIn = (half: number) => missedHint([...ink, ...guide.filter((_, n) => half * (values[n] - mid) < 0)], guide, undefined, view) ?? '';
    // Both halves earning their own side means naming one of them would tell only part of the round.
    return low.test(gapsIn(-1)) && high.test(gapsIn(1));
  });
  return misleading ? null : line;
}

export function useDrillRunner(opts: {
  engine: () => DrawingEngine | null;
  refs: RefItem[];
  setRef: (r: RefItem | null) => void;
  setGuides: (g: Guides) => void;
  progress: Progress;
  setProgress: (p: Progress) => void;
}) {
  const [config, setConfig] = useState<DrillConfig>({ source: 'geometry', shapes: ['lines', 'circles', 'scurves', 'boxes'], category: 'All', seconds: 60 });
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [rounds, setRounds] = useState<DrillRound[]>([]);
  const [target, setTarget] = useState<DrillTarget | null>(null);
  // Render copy of the session aggregates; the authoritative copy lives in `st`.
  const [totals, setTotals] = useState<DrillTotals>(EMPTY_TOTALS);
  const [roundTitle, setRoundTitle] = useState('');
  const [lastScore, setLastScore] = useState<number | null>(null);

  // Drift or missed-part line of the latest completed round (null: none). beginRound leaves it, so it outlasts a quick advance.
  const [hint, setHint] = useState<string | null>(null);

  const o = useRef(opts);
  o.current = opts;
  const st = useRef({ start: 0, roundStart: 0, deadline: 0, pausedLeft: 0, idx: 0, deck: [] as RefItem[], target: null as DrillTarget | null, config, active: false, totals: EMPTY_TOTALS });
  st.current.config = config;

  const pickRefs = (cfg: DrillConfig) => {
    const pool = o.current.refs.filter((r) => cfg.category === 'All' || r.category === cfg.category);
    const deck = [...pool];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  };

  const beginRound = useCallback(() => {
    const s = st.current;
    const cfg = s.config;
    const e = o.current.engine();
    e?.reset();
    s.roundStart = e?.nextStrokeId() ?? 0;
    s.deadline = performance.now() + cfg.seconds * 1000;
    setRemaining(cfg.seconds * 1000);
    setLastScore(null);
    if (cfg.source === 'geometry') {
      const shape = cfg.shapes[Math.floor(Math.random() * cfg.shapes.length)] ?? 'lines';
      const t = generateDrill(shape, (Math.random() * 2 ** 31) | 0);
      s.target = t;
      setTarget(t);
      setRoundTitle(t.title);
      o.current.setRef(null);
      o.current.setGuides({ active: t.path, done: [] });
    } else {
      if (s.deck.length === 0) s.deck = pickRefs(cfg);
      const ref = s.deck.shift() ?? null;
      s.target = null;
      setTarget(null);
      setRoundTitle(ref?.title ?? 'No references in this category');
      o.current.setGuides({ done: [] });
      o.current.setRef(ref);
    }
  }, []);

  const endRound = useCallback(() => {
    const s = st.current;
    // A stopped session accepts no more rounds (e.g. a late timer tick).
    if (!s.active) return;
    const e = o.current.engine();
    let score: number | null = null;
    // Stays null for unscored rounds (reference drills, no ink), which clears the previous line.
    let line: string | null = null;
    if (s.target && e) {
      const target = sampleSvgPathDom(s.target.path, 6);
      const res = scoreEngineStrokes(e, s.roundStart, target);
      score = res ? res.score : 0;
      // Same samples the score used; the view is read now so the words match the screen at scoring time.
      if (res) {
        const { ink, guide } = res.samples;
        const view = e.screenTransform();
        // Same order as a lesson step: drift first, the missed part second.
        line = shownHint({ hint: driftHint(ink, guide, view), missed: drillMissedHint(ink, guide, view, target.length) });
      }
    }
    let thumb: string | null = null;
    if (e && !e.isEmpty()) {
      try {
        thumb = e.exportCanvas({ scale: 0.12, background: '#16161a' }).toDataURL('image/png');
      } catch {
        thumb = null;
      }
    }
    setLastScore(score);
    // Every completed round replaces the line, including with nothing.
    setHint(line);
    // Count the round in the ref right away so stop() can read it synchronously.
    // Unscored (null) rounds count as rounds but stay out of the average.
    const t = s.totals;
    s.totals = { count: t.count + 1, scored: t.scored + (score == null ? 0 : 1), sum: t.sum + (score ?? 0) };
    setTotals(s.totals);
    // Built outside the updater: beginRound() may replace s.target before React runs it.
    const round: DrillRound = { index: s.idx++, title: s.target?.title ?? '', score, thumb };
    // Only the thumbnail history is capped.
    setRounds((r) => [...r, round].slice(-24));
  }, []);

  const start = useCallback(() => {
    st.current.idx = 0;
    st.current.deck = [];
    // Open a new session with fresh aggregates.
    st.current.active = true;
    st.current.totals = EMPTY_TOTALS;
    setTotals(EMPTY_TOTALS);
    setRounds([]);
    // A new session must not show the previous session's line.
    setHint(null);
    setRunning(true);
    setPaused(false);
    beginRound();
  }, [beginRound]);

  const stop = useCallback(() => {
    // The ref flips immediately, so a repeated stop() before re-render cannot save twice.
    if (!st.current.active) return;
    // Close the final round first so it is part of the saved totals.
    endRound();
    st.current.active = false;
    setRunning(false);
    setPaused(false);
    o.current.setGuides({ done: [] });
    // Persist once, outside any React state updater (updaters may be re-run).
    const t = st.current.totals;
    o.current.setProgress(recordDrillSession(o.current.progress, t.count, drillAverage(t)));
  }, [endRound]);

  const skip = useCallback(() => {
    if (!running) return;
    endRound();
    setPaused(false);
    beginRound();
  }, [running, endRound, beginRound]);

  const togglePause = useCallback(() => {
    if (!running) return;
    const s = st.current;
    if (paused) {
      s.deadline = performance.now() + s.pausedLeft;
      setPaused(false);
    } else {
      s.pausedLeft = Math.max(0, s.deadline - performance.now());
      setPaused(true);
    }
  }, [running, paused]);

  // Timer loop.
  useEffect(() => {
    if (!running || paused) return;
    let raf = 0;
    let lastSet = 0;
    const tick = () => {
      const left = st.current.deadline - performance.now();
      if (left <= 0) {
        endRound();
        beginRound();
      } else if (performance.now() - lastSet > 120) {
        lastSet = performance.now();
        setRemaining(left);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, paused, endRound, beginRound]);

  /** Live score for geometry drills after each stroke. */
  const onStroke = useCallback(() => {
    const s = st.current;
    const e = o.current.engine();
    if (!running || !s.target || !e) return;
    const res = scoreEngineStrokes(e, s.roundStart, sampleSvgPathDom(s.target.path, 6));
    setLastScore(res ? res.score : null);
  }, [running]);

  return { config, setConfig, running, paused, remaining, rounds, totals, target, roundTitle, lastScore, hint, start, stop, skip, togglePause, onStroke };
}
