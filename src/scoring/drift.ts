// Drift hint: turns a steady offset between ink and guide into one sentence that says which way to correct.
// Pure geometry on canvas points. Directions are named as seen on screen, so the caller passes the view rotation and flip.

import { PointGrid } from './accuracy';
import type { Point } from './path';

/** Fewer ink points than this (about 40 px of line) say too little about a trend. */
const MIN_INK_POINTS = 10;
/** Offsets shorter than this many canvas pixels are normal hand wobble. */
const MIN_DRIFT = 3;
/** Share of the mean distance that must point one way; scattered errors cancel out and stay below it. */
const MIN_CONSISTENCY = 0.6;

/**
 * Turns a page offset into the offset seen on screen (`rot` in radians, clockwise; zoom and fit scale are left out).
 * Follows the paper's CSS `rotate(rot) scaleX(-1)`: the mirror applies to the page first, then the rotation.
 */
export function toScreenOffset(dx: number, dy: number, view: { rot: number; flip: boolean }) {
  // A flipped view mirrors the page left to right, before any turning.
  const x = view.flip ? -dx : dx;
  // Canvas y grows downwards, so this standard rotation matrix turns clockwise on screen, as CSS does.
  const [cos, sin] = [Math.cos(view.rot), Math.sin(view.rot)];
  return { dx: x * cos - dy * sin, dy: x * sin + dy * cos };
}

/** One-line correction such as "Your line sits about 6 px too low", or null when there is no clear direction. */
export function driftHint(ink: Point[], guide: Point[], view = { rot: 0, flip: false }): string | null {
  if (ink.length < MIN_INK_POINTS || guide.length === 0) return null;
  // Ink is continuous, so the last nearest point is a good first guess for the next one and most cells are skipped.
  const grid = new PointGrid(guide, 64);
  let near = guide[0];
  // Sum the offsets as vectors (opposite errors cancel) and as plain lengths (they do not).
  let [dx, dy, total] = [0, 0, 0];
  for (const p of ink) {
    near = grid.nearest(p, near);
    dx += p.x - near.x;
    dy += p.y - near.y;
    total += Math.hypot(p.x - near.x, p.y - near.y);
  }
  // Stay silent unless the offset is both big enough to matter and mostly in one direction.
  const drift = Math.hypot(dx, dy) / ink.length;
  if (drift < MIN_DRIFT || drift < (MIN_CONSISTENCY * total) / ink.length) return null;
  // Words describe what the user sees, so turn the summed offset into screen directions first. The amount stays in page pixels.
  const seen = toScreenOffset(dx, dy, view);
  // Name only the dominant axis. Screen y grows downwards, so positive dy means the ink looks too low.
  const side = Math.abs(seen.dy) >= Math.abs(seen.dx) ? (seen.dy > 0 ? 'low' : 'high') : seen.dx > 0 ? 'far right' : 'far left';
  return `Your line sits about ${Math.round(drift)} px too ${side}`;
}
