// Missed-part hint: turns the untraced guide samples into one sentence that says where the gap is.
// Pure geometry on page points. Sides are named as seen on screen, so the caller passes the view rotation and flip.
import { tracedBy } from './accuracy';
import { toScreenOffset } from './drift';
import type { Point } from './path';

/** Below this share of missed guide samples the gap is too small to mention. */
const MIN_MISSED = 0.15;
/** The missed samples must sit this far off centre, as a share of the box size, to name a side. */
const MIN_OFFSET = 0.2;
/** A box thinner than this many pixels has no meaningful sides on that axis. */
const MIN_BOX = 20;

/** The line beside the score: drift wins, and the missed-part hint fills in when there is no drift hint. */
export function shownHint(score: { hint: string | null; missed: string | null } | null): string | null {
  return score?.hint ?? score?.missed ?? null;
}

/**
 * The untraced stretches of the guide, as polylines in canvas coordinates, for marking them on the page.
 * `subpaths` holds one sampled polyline per subpath, so a stretch never runs from one shape into the next.
 */
export function missedSegments(ink: Point[], subpaths: Point[][], tolerance?: number): Point[][] {
  // Same as the hint: without ink there is no part to point at.
  if (ink.length === 0) return [];
  const traced = tracedBy(ink, tolerance);
  // The hint's threshold, applied to each run: a share of all guide samples, not of one subpath.
  const minRun = MIN_MISSED * subpaths.reduce((n, sub) => n + sub.length, 0);
  return subpaths.flatMap((sub) => {
    const runs: Point[][] = [];
    // A missed sample extends the open run, or opens one when the sample before it was traced (or is absent).
    sub.forEach((p, i) => {
      if (traced(p)) return;
      if (i > 0 && !traced(sub[i - 1])) runs[runs.length - 1].push(p);
      else runs.push([p]);
    });
    // On a closed shape, a gap across the start point shows up as a run at each end. Join them before measuring length.
    // Both end samples must be missed: if the last one is traced, the final run is a separate gap elsewhere.
    const [first, last] = [sub[0], sub[sub.length - 1]];
    if (runs.length > 1 && !traced(first) && !traced(last) && Math.hypot(first.x - last.x, first.y - last.y) < 1) runs[0] = [...runs.pop()!, ...runs[0]];
    return runs.filter((run) => run.length >= minRun);
  });
}

/** One line such as "You left out part of the guide on the right", or null when no side stands out. */
export function missedHint(ink: Point[], guide: Point[], tolerance?: number, view = { rot: 0, flip: false }): string | null {
  // Without ink the whole guide is missing, so there is no part to point at.
  if (ink.length === 0) return null;
  const traced = tracedBy(ink, tolerance);
  const missed = guide.filter((p) => !traced(p));
  // The length test also covers an empty guide.
  if (missed.length === 0 || missed.length < MIN_MISSED * guide.length) return null;
  // Turns a page position the way the paper is shown, using the drift hint's transform (linear, so it works on positions).
  const seen = (p: Point) => {
    const { dx, dy } = toScreenOffset(p.x, p.y, view);
    return { x: dx, y: dy };
  };
  // Coverage above is judged on the page; only the side rule below works with on-screen positions.
  const [seenGuide, seenMissed] = [guide.map(seen), missed.map(seen)];
  // Names one axis: -1 or 1 for the low or high side of the guide's bounding box, 0 for neither.
  const side = (axis: 'x' | 'y'): number => {
    // A loop finds the box edges, since spreading a long guide into Math.min could overflow the stack.
    let [min, max] = [Infinity, -Infinity];
    for (const p of seenGuide) [min, max] = [Math.min(min, p[axis]), Math.max(max, p[axis])];
    const size = max - min;
    const offset = seenMissed.reduce((sum, p) => sum + p[axis], 0) / seenMissed.length - (min + max) / 2;
    return size >= MIN_BOX && Math.abs(offset) >= MIN_OFFSET * size ? Math.sign(offset) : 0;
  };
  const [x, y] = [side('x'), side('y')];
  // Gaps spread evenly around the centre name no side.
  if (!x && !y) return null;
  // Screen y grows downwards, so a positive y side is the lower one.
  const across = x > 0 ? 'right' : 'left';
  const where = x && y ? `at the ${y > 0 ? 'lower' : 'upper'} ${across}` : x ? `on the ${across}` : `at the ${y > 0 ? 'bottom' : 'top'}`;
  return `You left out part of the guide ${where}`;
}
