// Drift hint for a scored lesson step.
// Purpose: turn a steady offset between ink and guide into one sentence that says which way to correct.
// Responsibility: pure geometry on canvas-space points. It never touches scores, saved data or the view, so the
// caller must hide the hint while the canvas is rotated or flipped (canvas directions are then wrong on screen).

import type { Point } from './path';

/** Fewer ink points than this (about 40 px of line) say too little about a trend. */
const MIN_INK_POINTS = 10;
/** Offsets shorter than this many canvas pixels are normal hand wobble. */
const MIN_DRIFT = 3;
/** Share of the mean distance that must point one way; scattered errors cancel out and stay below it. */
const MIN_CONSISTENCY = 0.6;

/** Vector from the guide point nearest to `p` to `p` itself. `guide` must not be empty. */
function offsetFromGuide(p: Point, guide: Point[]): Point {
  let best = guide[0];
  let bestSq = Infinity;
  for (const g of guide) {
    // Keep the nearest guide point so far; squared lengths avoid a square root per pair.
    const sq = (p.x - g.x) ** 2 + (p.y - g.y) ** 2;
    if (sq < bestSq) {
      bestSq = sq;
      best = g;
    }
  }
  return { x: p.x - best.x, y: p.y - best.y };
}

/** One-line correction such as "Your line sits about 6 px too low", or null when there is no clear direction. */
export function driftHint(ink: Point[], guide: Point[]): string | null {
  if (ink.length < MIN_INK_POINTS || guide.length === 0) return null;
  // Sum the offsets as vectors (opposite errors cancel) and as plain lengths (they do not).
  let [dx, dy, total] = [0, 0, 0];
  for (const p of ink) {
    const o = offsetFromGuide(p, guide);
    dx += o.x;
    dy += o.y;
    total += Math.hypot(o.x, o.y);
  }
  // Stay silent unless the offset is both big enough to matter and mostly in one direction.
  const drift = Math.hypot(dx, dy) / ink.length;
  if (drift < MIN_DRIFT || drift < (MIN_CONSISTENCY * total) / ink.length) return null;
  // Name only the dominant axis. Canvas y grows downwards, so positive dy means the ink is too low.
  const side = Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'low' : 'high') : dx > 0 ? 'far right' : 'far left';
  return `Your line sits about ${Math.round(drift)} px too ${side}`;
}
