// Missed-part hint: turns the untraced guide samples into one sentence that says where the gap is.
// Pure geometry on page points, so shownHint hides it on a rotated or flipped canvas, where directions differ.

import { tracedBy } from './accuracy';
import type { Point } from './path';

/** Below this share of missed guide samples the gap is too small to mention. */
const MIN_MISSED = 0.15;
/** The missed samples must sit this far off centre, as a share of the box size, to name a side. */
const MIN_OFFSET = 0.2;
/** A box thinner than this many pixels has no meaningful sides on that axis. */
const MIN_BOX = 20;

/** The line beside the score: drift wins, and the missed-part hint fills in only on an upright canvas. */
export function shownHint(score: { hint: string | null; missed: string | null } | null, upright: boolean): string | null {
  return score?.hint ?? (upright ? score?.missed : null) ?? null;
}

/** One line such as "You left out part of the guide on the right", or null when no side stands out. */
export function missedHint(ink: Point[], guide: Point[], tolerance?: number): string | null {
  // Without ink the whole guide is missing, so there is no part to point at.
  if (ink.length === 0) return null;
  const traced = tracedBy(ink, tolerance);
  const missed = guide.filter((p) => !traced(p));
  // The length test also covers an empty guide.
  if (missed.length === 0 || missed.length < MIN_MISSED * guide.length) return null;
  // Names one axis: -1 or 1 for the low or high side of the guide's bounding box, 0 for neither.
  const side = (axis: 'x' | 'y'): number => {
    // A loop finds the box edges, since spreading a long guide into Math.min could overflow the stack.
    let [min, max] = [Infinity, -Infinity];
    for (const p of guide) [min, max] = [Math.min(min, p[axis]), Math.max(max, p[axis])];
    const size = max - min;
    const offset = missed.reduce((sum, p) => sum + p[axis], 0) / missed.length - (min + max) / 2;
    return size >= MIN_BOX && Math.abs(offset) >= MIN_OFFSET * size ? Math.sign(offset) : 0;
  };
  const [x, y] = [side('x'), side('y')];
  // Gaps spread evenly around the centre name no side.
  if (!x && !y) return null;
  // Canvas y grows downwards, so a positive y side is the lower one.
  const across = x > 0 ? 'right' : 'left';
  const where = x && y ? `at the ${y > 0 ? 'lower' : 'upper'} ${across}` : x ? `on the ${across}` : `at the ${y > 0 ? 'bottom' : 'top'}`;
  return `You left out part of the guide ${where}`;
}
