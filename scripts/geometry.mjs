// Shared geometry helpers for generating lesson guides and construction sheets.
// All coordinates are in the app's 1600 × 1000 document space.

const f = (n) => Math.round(n * 10) / 10;
export const pt = (x, y) => ({ x, y });

export function line(x0, y0, x1, y1) {
  return `M ${f(x0)} ${f(y0)} L ${f(x1)} ${f(y1)}`;
}

export function poly(points, close = false) {
  const [p0, ...rest] = points;
  return `M ${f(p0[0])} ${f(p0[1])} ` + rest.map((p) => `L ${f(p[0])} ${f(p[1])}`).join(' ') + (close ? ' Z' : '');
}

/** Elliptical arc as cubic Béziers (rot in degrees, angles in degrees). */
export function ellipseArc(cx, cy, rx, ry, rot, a0, a1, move = true) {
  const r = (rot * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const map = (u, v) => [cx + u * rx * cos - v * ry * sin, cy + u * rx * sin + v * ry * cos];
  let start = (a0 * Math.PI) / 180;
  const end = (a1 * Math.PI) / 180;
  const total = end - start;
  const nSeg = Math.max(1, Math.ceil(Math.abs(total) / (Math.PI / 2)));
  const delta = total / nSeg;
  const k = (4 / 3) * Math.tan(delta / 4);
  let d = '';
  const [sx, sy] = map(Math.cos(start), Math.sin(start));
  if (move) d += `M ${f(sx)} ${f(sy)} `;
  for (let i = 0; i < nSeg; i++) {
    const a = start;
    const b = start + delta;
    const [c1x, c1y] = map(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a));
    const [c2x, c2y] = map(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b));
    const [ex, ey] = map(Math.cos(b), Math.sin(b));
    d += `C ${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(ex)} ${f(ey)} `;
    start = b;
  }
  return d.trim();
}

export function ellipse(cx, cy, rx, ry, rot = 0, startDeg = 0) {
  return ellipseArc(cx, cy, rx, ry, rot, startDeg, startDeg + 360) + ' Z';
}

export const circle = (cx, cy, r, startDeg = 0) => ellipse(cx, cy, r, r, 0, startDeg);

/** Smooth curve through points (Catmull–Rom converted to cubic Béziers). */
export function smooth(points, closed = false, tension = 1) {
  const P = points;
  const n = P.length;
  const get = (i) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  let d = `M ${f(P[0][0])} ${f(P[0][1])} `;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    const c1 = [p1[0] + ((p2[0] - p0[0]) / 6) * tension, p1[1] + ((p2[1] - p0[1]) / 6) * tension];
    const c2 = [p2[0] - ((p3[0] - p1[0]) / 6) * tension, p2[1] - ((p3[1] - p1[1]) / 6) * tension];
    d += `C ${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])} `;
  }
  return (d + (closed ? 'Z' : '')).trim();
}

export function cubicAt(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return [
    mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0],
    mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1],
  ];
}

export function cubic(p0, p1, p2, p3) {
  return `M ${f(p0[0])} ${f(p0[1])} C ${f(p1[0])} ${f(p1[1])} ${f(p2[0])} ${f(p2[1])} ${f(p3[0])} ${f(p3[1])}`;
}

export function quad(p0, c, p1) {
  return `M ${f(p0[0])} ${f(p0[1])} Q ${f(c[0])} ${f(c[1])} ${f(p1[0])} ${f(p1[1])}`;
}

/** Point along the line from p toward vanishing point vp at a given x. */
export function towardAtX(p, vp, x) {
  const t = (x - p[0]) / (vp[0] - p[0]);
  return [x, p[1] + (vp[1] - p[1]) * t];
}

/** Intersection of line a1→a2 with b1→b2. */
export function intersect(a1, a2, b1, b2) {
  const d = (a1[0] - a2[0]) * (b1[1] - b2[1]) - (a1[1] - a2[1]) * (b1[0] - b2[0]);
  const t = ((a1[0] - b1[0]) * (b1[1] - b2[1]) - (a1[1] - b1[1]) * (b1[0] - b2[0])) / d;
  return [a1[0] + t * (a2[0] - a1[0]), a1[1] + t * (a2[1] - a1[1])];
}

/** Rounded capsule outline around the segment p0→p1 with radius r. */
export function capsule(p0, p1, r) {
  const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  const deg = (ang * 180) / Math.PI;
  const nx = -Math.sin(ang) * r;
  const ny = Math.cos(ang) * r;
  // Side A, round cap at p1, side B back, round cap at p0.
  let d = `M ${f(p0[0] + nx)} ${f(p0[1] + ny)} L ${f(p1[0] + nx)} ${f(p1[1] + ny)} `;
  d += ellipseArc(p1[0], p1[1], r, r, 0, deg + 90, deg - 90, false) + ' ';
  d += `L ${f(p0[0] - nx)} ${f(p0[1] - ny)} `;
  d += ellipseArc(p0[0], p0[1], r, r, 0, deg - 90, deg - 270, false) + ' Z';
  return d;
}

export const join = (...parts) => parts.filter(Boolean).join(' ');

// ───────────────── shading helpers ─────────────────

/** Even-odd point-in-polygon test. */
export function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export const inEllipse = (cx, cy, rx, ry, x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/** Points along an ellipse (rot in degrees), for building regions. */
export function ellipsePts(cx, cy, rx, ry, rot = 0, a0 = 0, a1 = 360, n = 48) {
  const r = (rot * Math.PI) / 180;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    const u = Math.cos(a) * rx;
    const v = Math.sin(a) * ry;
    out.push([cx + u * Math.cos(r) - v * Math.sin(r), cy + u * Math.sin(r) + v * Math.cos(r)]);
  }
  return out;
}

/**
 * Parallel hatching: lines at angleDeg, `spacing` apart, kept only where inside(x, y) is true.
 * bbox = [x0, y0, x1, y1] bounds the search. Runs shorter than minLen are dropped.
 */
export function hatch(inside, angleDeg, spacing, bbox, { minLen = 14, offset = 0.5, inset = 3 } = {}) {
  const a = (angleDeg * Math.PI) / 180;
  const d = [Math.cos(a), Math.sin(a)];
  const nrm = [-d[1], d[0]];
  const [x0, y0, x1, y1] = bbox;
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const proj = (v, p) => v[0] * p[0] + v[1] * p[1];
  const ns = corners.map((p) => proj(nrm, p));
  const ts = corners.map((p) => proj(d, p));
  const [nMin, nMax, tMin, tMax] = [Math.min(...ns), Math.max(...ns), Math.min(...ts), Math.max(...ts)];
  const out = [];
  for (let s = nMin + spacing * offset; s <= nMax; s += spacing) {
    let runStart = null;
    let prev = null;
    for (let t = tMin; t <= tMax + 2; t += 2) {
      const p = [nrm[0] * s + d[0] * t, nrm[1] * s + d[1] * t];
      const ok = t <= tMax && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 && inside(p[0], p[1]);
      if (ok && runStart === null) runStart = p;
      if (!ok && runStart !== null) {
        const len = Math.hypot(prev[0] - runStart[0], prev[1] - runStart[1]);
        if (len >= minLen + 2 * inset) {
          const k = inset / len;
          out.push(line(runStart[0] + (prev[0] - runStart[0]) * k, runStart[1] + (prev[1] - runStart[1]) * k, prev[0] - (prev[0] - runStart[0]) * k, prev[1] - (prev[1] - runStart[1]) * k));
        }
        runStart = null;
      }
      prev = p;
    }
  }
  return out.join(' ');
}
