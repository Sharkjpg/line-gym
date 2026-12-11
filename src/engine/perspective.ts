// Perspective ruler maths. Pure functions so they can be unit-tested.
//
// While snapping, a stroke starts free; once the pen has moved far enough to
// show a direction, the stroke locks to the closest of: the line through the
// start point and each vanishing point, plus (in 1- and 2-point perspective)
// the horizontal and vertical. Every later point is projected onto that line.

import type { PerspectiveGuide } from './types';

export interface Pt {
  x: number;
  y: number;
}

/** Unit directions a stroke starting at `s` may snap to. */
export function snapDirections(g: PerspectiveGuide, s: Pt): Pt[] {
  const out: Pt[] = [];
  for (const v of g.vps) {
    const dx = v.x - s.x;
    const dy = v.y - s.y;
    const len = Math.hypot(dx, dy);
    if (len > 1) out.push({ x: dx / len, y: dy / len });
  }
  if (g.horizontal) out.push({ x: 1, y: 0 });
  if (g.vertical) out.push({ x: 0, y: 1 });
  return out;
}

/** The direction (from `dirs`) that best matches the movement `move`. */
export function pickDirection(dirs: Pt[], move: Pt): Pt | null {
  const len = Math.hypot(move.x, move.y);
  if (len === 0 || dirs.length === 0) return null;
  let best: Pt | null = null;
  let bestDot = -1;
  for (const d of dirs) {
    const dot = Math.abs((move.x * d.x + move.y * d.y) / len);
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}

/** Project p onto the line through s with unit direction d. */
export function projectOnLine(s: Pt, d: Pt, p: Pt): Pt {
  const t = (p.x - s.x) * d.x + (p.y - s.y) * d.y;
  return { x: s.x + d.x * t, y: s.y + d.y * t };
}

/** Default vanishing points for 1-, 2- and 3-point perspective on the 1600 × 1000 page. */
export function defaultVanishingPoints(count: 1 | 2 | 3): Pt[] {
  if (count === 1) return [{ x: 800, y: 420 }];
  if (count === 2) return [
    { x: 90, y: 420 },
    { x: 1510, y: 420 },
  ];
  return [
    { x: 90, y: 360 },
    { x: 1510, y: 360 },
    { x: 800, y: 985 },
  ];
}

/** Snap guide for a ruler setting: 1-point also snaps flat and upright lines, 2-point upright lines. */
export function guideFor(count: 1 | 2 | 3, vps: Pt[]): PerspectiveGuide {
  return { vps: vps.slice(0, count), horizontal: count === 1, vertical: count <= 2 };
}
