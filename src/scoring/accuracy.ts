// Stroke-accuracy scoring.
//
// Compares the points a user drew against points sampled along a target path
// (both in the same "document" coordinate space) and returns an honest score:
//
//   precision  – how close the drawn ink stays to the target (average distance
//                from each drawn point to the nearest point on the target,
//                capped so one stray flick can't zero the score).
//   coverage   – how much of the target was actually traced (fraction of target
//                samples that have drawn ink within a tolerance).
//
//   score = 100 × precision × coverage^0.75
//
// A perfect trace scores 100. Tracing the right shape but drifting half a
// tolerance away still passes (~83). Drawing only half the guide, or drawing it
// a full tolerance off, fails (<70). Scribbles far away score ~0.

import { Point, resample } from './path';

export interface ScoreOptions {
  /** Distance (document units) considered "on the line". Default 16. */
  tolerance?: number;
  /** Spacing used to resample the drawn strokes. Default 4. */
  spacing?: number;
}

export interface StrokeScore {
  /** 0–100, integer. */
  score: number;
  /** Mean distance from drawn points to the target, in document units. */
  avgError: number;
  /** 0–1 share of the target that has ink near it. */
  coverage: number;
  /** 0–1 closeness component. */
  precision: number;
  /** Number of drawn sample points used. */
  drawnPoints: number;
  /** The ink and guide samples this score was measured on, so the drift hint reads the same points. */
  samples: { ink: Point[]; guide: Point[] };
  passed: boolean;
}

export const PASS_THRESHOLD = 75;
export const DEFAULT_TOLERANCE = 16;

function distToSegmentSq(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = a.x + dx * t - p.x;
  const qy = a.y + dy * t - p.y;
  return qx * qx + qy * qy;
}

/** Distance from p to the nearest point on any of the target polylines. */
export function distanceToPolylines(p: Point, polylines: Point[][]): number {
  let best = Infinity;
  for (const pl of polylines) {
    if (pl.length === 1) {
      best = Math.min(best, (p.x - pl[0].x) ** 2 + (p.y - pl[0].y) ** 2);
      continue;
    }
    for (let i = 1; i < pl.length; i++) {
      const d = distToSegmentSq(p, pl[i - 1], pl[i]);
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

/** Simple uniform grid for fast nearest-ink lookups when computing coverage. */
export class PointGrid {
  private cells = new Map<string, Point[]>();
  constructor(points: Point[], private cell: number) {
    for (const p of points) {
      const k = this.key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      const arr = this.cells.get(k);
      if (arr) arr.push(p);
      else this.cells.set(k, [p]);
    }
  }
  private key(cx: number, cy: number) {
    return cx + ',' + cy;
  }
  /** True if any stored point is within r (r must be <= cell size). */
  hasWithin(p: Point, r: number): boolean {
    const cx = Math.floor(p.x / this.cell);
    const cy = Math.floor(p.y / this.cell);
    const r2 = r * r;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const arr = this.cells.get(this.key(cx + dx, cy + dy));
        if (!arr) continue;
        for (const q of arr) if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= r2) return true;
      }
    return false;
  }
  /** Exact nearest stored point. `best` is any stored point as first guess; a close one rules out most cells at once. */
  nearest(p: Point, best: Point): Point {
    let bestSq = (best.x - p.x) ** 2 + (best.y - p.y) ** 2;
    // Gap along one axis between v and the cell that holds w (0 inside it).
    const gap = (v: number, w: number) => Math.max(0, Math.abs(v - (Math.floor(w / this.cell) + 0.5) * this.cell) - this.cell / 2);
    for (const points of this.cells.values()) {
      // A cell no closer than `best` cannot hold a closer point.
      if (gap(p.x, points[0].x) ** 2 + gap(p.y, points[0].y) ** 2 >= bestSq) continue;
      for (const q of points) {
        const sq = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (sq < bestSq) [best, bestSq] = [q, sq];
      }
    }
    return best;
  }
}

/** The coverage rule: a guide sample counts as traced when ink lies within 1.5 × tolerance of it. */
export function tracedBy(ink: Point[], tolerance = DEFAULT_TOLERANCE): (sample: Point) => boolean {
  const reach = tolerance * 1.5;
  // Cells as wide as the reach let the lookup check only the neighbouring cells.
  const grid = new PointGrid(ink, reach);
  return (sample) => grid.hasWithin(sample, reach);
}

/**
 * Score drawn strokes against a target.
 * @param target  Points sampled along the target path, one array per subpath.
 * @param strokes Drawn strokes, each an array of points (document space).
 */
export function scoreStrokes(target: Point[][], strokes: Point[][], opts: ScoreOptions = {}): StrokeScore {
  const tol = opts.tolerance ?? DEFAULT_TOLERANCE;
  const spacing = opts.spacing ?? 4;
  const targets = target.filter((t) => t.length > 0);
  const empty: StrokeScore = { score: 0, avgError: Infinity, coverage: 0, precision: 0, drawnPoints: 0, samples: { ink: [], guide: [] }, passed: false };
  if (targets.length === 0) return empty;

  // Resample drawn strokes so fast (sparse) and slow (dense) strokes weigh the same.
  const drawn: Point[] = [];
  for (const s of strokes) {
    if (s.length === 0) continue;
    for (const p of resample(s, spacing)) drawn.push(p);
  }
  if (drawn.length < 2) return { ...empty, drawnPoints: drawn.length };

  // Precision: mean capped distance from ink to target.
  const cap = tol * 3;
  let sum = 0;
  let rawSum = 0;
  for (const p of drawn) {
    const d = distanceToPolylines(p, targets);
    rawSum += d;
    sum += Math.min(d, cap);
  }
  const avgError = rawSum / drawn.length;
  const precision = Math.max(0, 1 - sum / drawn.length / cap);

  // Coverage: share of target samples that pass the shared traced rule.
  const traced = tracedBy(drawn, tol);
  const guide: Point[] = [];
  let total = 0;
  let hit = 0;
  for (const pl of targets) {
    // Ensure the target is densely sampled relative to the tolerance.
    const dense = resample(pl, Math.min(spacing * 1.5, tol / 2));
    for (const t of dense) {
      total++;
      guide.push(t);
      // Only samples that pass the traced rule count towards coverage.
      if (traced(t)) hit++;
    }
  }
  const coverage = total === 0 ? 0 : hit / total;

  const score = Math.round(100 * precision * Math.pow(coverage, 0.75));
  return {
    score: Math.max(0, Math.min(100, score)),
    avgError,
    coverage,
    precision,
    drawnPoints: drawn.length,
    samples: { ink: drawn, guide },
    passed: score >= PASS_THRESHOLD,
  };
}

/** Letter grade for an overall lesson percentage. */
export function gradeFor(percent: number): string {
  if (percent >= 95) return 'S';
  if (percent >= 88) return 'A';
  if (percent >= 80) return 'B';
  if (percent >= 70) return 'C';
  if (percent >= 60) return 'D';
  return 'F';
}

/** Overall lesson score: mean of each step's best score. */
export function lessonScore(stepScores: number[]): number {
  if (stepScores.length === 0) return 0;
  return Math.round(stepScores.reduce((a, b) => a + b, 0) / stepScores.length);
}
