// "Show me" demo geometry: works out how much of a lesson guide has been drawn at a given moment.
import { Point, polylineLength } from '../scoring/path';

/** The first `fraction` (clamped to 0..1) of the total guide length, walking subpaths in order without joining them. */
export function demoPrefix(subpaths: Point[][], fraction: number): Point[][] {
  // Length still to draw; a NaN fraction counts as 0.
  let left = Math.min(1, Math.max(0, fraction || 0)) * subpaths.reduce((sum, pts) => sum + polylineLength(pts), 0);
  const out: Point[][] = [];
  for (const pts of subpaths) {
    // Nothing left: later subpaths have not been started (this also covers zero-length input).
    if (left <= 0) break;
    const drawn = [pts[0]];
    // Spend the remaining length segment by segment.
    for (let i = 1; i < pts.length && left > 0; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      // The segment the pen is inside ends part-way, at an interpolated point.
      const t = len > left ? left / len : 1;
      drawn.push(t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      left -= len;
    }
    // A lone point (or an empty subpath) is not a line.
    if (drawn.length > 1) out.push(drawn);
  }
  return out;
}
