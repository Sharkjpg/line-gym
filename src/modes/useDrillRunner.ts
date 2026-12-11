import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingEngine } from '../engine/DrawingEngine';
import { DrillShape, DrillTarget, generateDrill } from '../drills/generate';
import type { RefItem } from '../library';
import { sampleSvgPathDom } from '../scoring/path';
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
  const [roundTitle, setRoundTitle] = useState('');
  const [lastScore, setLastScore] = useState<number | null>(null);

  const o = useRef(opts);
  o.current = opts;
  const st = useRef({ start: 0, roundStart: 0, deadline: 0, pausedLeft: 0, idx: 0, deck: [] as RefItem[], target: null as DrillTarget | null, config });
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
    const e = o.current.engine();
    let score: number | null = null;
    if (s.target && e) {
      const res = scoreEngineStrokes(e, s.roundStart, sampleSvgPathDom(s.target.path, 6));
      score = res ? res.score : 0;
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
    setRounds((r) => [...r, { index: s.idx++, title: s.target?.title ?? '', score, thumb }].slice(-24));
  }, []);

  const start = useCallback(() => {
    st.current.idx = 0;
    st.current.deck = [];
    setRounds([]);
    setRunning(true);
    setPaused(false);
    beginRound();
  }, [beginRound]);

  const stop = useCallback(() => {
    if (!running) return;
    endRound();
    setRunning(false);
    setPaused(false);
    o.current.setGuides({ done: [] });
    // Record the session (rounds are appended asynchronously; compute from state on next tick).
    setTimeout(() => {
      setRounds((rs) => {
        const scored = rs.filter((r) => r.score != null).map((r) => r.score as number);
        const avg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
        if (rs.length) o.current.setProgress(recordDrillSession(o.current.progress, rs.length, avg));
        return rs;
      });
    }, 0);
  }, [running, endRound]);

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

  return { config, setConfig, running, paused, remaining, rounds, target, roundTitle, lastScore, start, stop, skip, togglePause, onStroke };
}
