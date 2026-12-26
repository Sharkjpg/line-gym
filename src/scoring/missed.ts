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
 * One line such as "You left out part of the guide on the right", or null when no side stands out.
 * `oneSided` also silences the line when a gap big enough to mention lies on the opposite side of a named one.
 */
export function missedHint(ink: Point[], guide: Point[], tolerance?: number, view = { rot: 0, flip: false }, oneSided = false): string | null {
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
    // Name no side when the box is too thin on this axis or the gap sits too close to its centre.
    if (size < MIN_BOX ||Math.abs(offset) < MIN_OFFSET * size) return 0;
    const sign = Math.sign(offset);
    // Separate shapes can leave gaps on both sides, and the average would then name only the larger one.
    // Count missed samples as far out on the other side; enough of them make one named side misleading.
    const opposite = seenMissed.filter((p) => sign * (p[axis] - (min + max) / 2) <= -MIN_OFFSET * size).length;
    return oneSided && opposite >= MIN_MISSED * guide.length ? NaN : sign;
  };
  const [x, y] = [side('x'), side('y')];
  // Gaps spread evenly around the centre name no side. NaN marks a misleading axis and silences the whole line.
  if (Number.isNaN(x + y) || (!x && !y)) return null;
  // Screen y grows downwards, so a positive y side is the lower one.
  const across = x > 0 ? 'right' : 'left';
  const where = x && y ? `at the ${y > 0 ? 'lower' : 'upper'} ${across}` : x ? `on the ${across}` : `at the ${y > 0 ? 'bottom' : 'top'}`;
  return `You left out part of the guide ${where}`;
}
