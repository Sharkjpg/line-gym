// Pure-TypeScript SVG path sampler.
//
// In the app, target points come from SVGPathElement.getPointAtLength (see
// sampleSvgPathDom). This module provides an equivalent DOM-free sampler so the
// scoring math can be unit-tested in Node and used as a fallback.

export interface Point {
  x: number;
  y: number;
}

type Seg =
  | { kind: 'L'; a: Point; b: Point }
  | { kind: 'Q'; a: Point; c: Point; b: Point }
  | { kind: 'C'; a: Point; c1: Point; c2: Point; b: Point };

const TOKEN = /[MmLlHhVvCcSsQqTtZzAa]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

/** Parse an SVG path `d` string into subpaths of primitive segments (arcs become lines). */
export function parsePath(d: string): Seg[][] {
  const tokens = d.match(TOKEN) ?? [];
  const subpaths: Seg[][] = [];
  let cur: Seg[] = [];
  let i = 0;
  let cmd = '';
  let p: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let lastC: Point | null = null; // last cubic control (for S)
  let lastQ: Point | null = null; // last quadratic control (for T)

  const num = () => parseFloat(tokens[i++]);
  const isCmd = (t: string | undefined) => t !== undefined && /[A-Za-z]/.test(t);
  const flush = () => {
    if (cur.length) subpaths.push(cur);
    cur = [];
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    else if (!cmd) {
      i++;
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? p.x : 0;
    const oy = rel ? p.y : 0;
    switch (C) {
      case 'M': {
        flush();
        p = { x: ox + num(), y: oy + num() };
        start = p;
        // Subsequent pairs are implicit line-tos.
        cmd = rel ? 'l' : 'L';
        lastC = lastQ = null;
        break;
      }
      case 'L': {
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'L', a: p, b });
        p = b;
        lastC = lastQ = null;
        break;
      }
      case 'H': {
        const b = { x: (rel ? p.x : 0) + num(), y: p.y };
        cur.push({ kind: 'L', a: p, b });
        p = b;
        lastC = lastQ = null;
        break;
      }
      case 'V': {
        const b = { x: p.x, y: (rel ? p.y : 0) + num() };
        cur.push({ kind: 'L', a: p, b });
        p = b;
        lastC = lastQ = null;
        break;
      }
      case 'C': {
        const c1 = { x: ox + num(), y: oy + num() };
        const c2 = { x: ox + num(), y: oy + num() };
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'C', a: p, c1, c2, b });
        lastC = c2;
        lastQ = null;
        p = b;
        break;
      }
      case 'S': {
        const c1 = lastC ? { x: 2 * p.x - lastC.x, y: 2 * p.y - lastC.y } : p;
        const c2 = { x: ox + num(), y: oy + num() };
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'C', a: p, c1, c2, b });
        lastC = c2;
        lastQ = null;
        p = b;
        break;
      }
      case 'Q': {
        const c = { x: ox + num(), y: oy + num() };
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'Q', a: p, c, b });
        lastQ = c;
        lastC = null;
        p = b;
        break;
      }
      case 'T': {
        const c: Point = lastQ ? { x: 2 * p.x - lastQ.x, y: 2 * p.y - lastQ.y } : p;
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'Q', a: p, c, b });
        lastQ = c;
        lastC = null;
        p = b;
        break;
      }
      case 'A': {
        // Arcs are approximated by their chord; lesson paths are authored with curves instead.
        i += 5;
        const b = { x: ox + num(), y: oy + num() };
        cur.push({ kind: 'L', a: p, b });
        p = b;
        lastC = lastQ = null;
        break;
      }
      case 'Z': {
        if (p.x !== start.x || p.y !== start.y) cur.push({ kind: 'L', a: p, b: start });
        p = start;
        lastC = lastQ = null;
        // A Z with no following M continues from start.
        if (i < tokens.length && !isCmd(tokens[i])) cmd = 'L';
        break;
      }
      default:
        i++;
    }
  }
  flush();
  return subpaths;
}

function evalSeg(s: Seg, t: number): Point {
  const mt = 1 - t;
  switch (s.kind) {
    case 'L':
      return { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
    case 'Q':
      return {
        x: mt * mt * s.a.x + 2 * mt * t * s.c.x + t * t * s.b.x,
        y: mt * mt * s.a.y + 2 * mt * t * s.c.y + t * t * s.b.y,
      };
    case 'C':
      return {
        x: mt * mt * mt * s.a.x + 3 * mt * mt * t * s.c1.x + 3 * mt * t * t * s.c2.x + t * t * t * s.b.x,
        y: mt * mt * mt * s.a.y + 3 * mt * mt * t * s.c1.y + 3 * mt * t * t * s.c2.y + t * t * t * s.b.y,
      };
  }
}

/** Flatten a subpath into a dense polyline. */
function flatten(segs: Seg[]): Point[] {
  const out: Point[] = [];
  for (const s of segs) {
    const n = s.kind === 'L' ? 1 : 48;
    if (out.length === 0) out.push(evalSeg(s, 0));
    for (let k = 1; k <= n; k++) out.push(evalSeg(s, k / n));
  }
  return out;
}

export function polylineLength(pts: Point[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

/** Resample a polyline at a fixed arc-length spacing (always keeps both endpoints). */
export function resample(pts: Point[], spacing: number): Point[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [pts[0]];
  const out: Point[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen === 0) continue;
    let d = spacing - carry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      d += spacing;
    }
    carry = segLen - (d - spacing);
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > spacing * 0.25) out.push(last);
  return out;
}

/**
 * Sample an SVG path into evenly spaced points, one array per subpath
 * (DOM-free equivalent of stepping getPointAtLength).
 */
export function samplePath(d: string, spacing = 6): Point[][] {
  return parsePath(d)
    .map((segs) => resample(flatten(segs), spacing))
    .filter((pts) => pts.length > 0);
}

/**
 * Browser implementation using SVGPathElement.getPointAtLength, as the lesson
 * engine does at runtime. Each subpath ("M ...") is sampled separately so jumps
 * between subpaths are not treated as part of the target.
 */
export function sampleSvgPathDom(d: string, spacing = 6): Point[][] {
  if (typeof document === 'undefined') return samplePath(d, spacing);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.style.visibility = 'hidden';
  document.body.appendChild(svg);
  try {
    const parts = splitSubpaths(d);
    const result: Point[][] = [];
    for (const part of parts) {
      const el = document.createElementNS(NS, 'path');
      el.setAttribute('d', part);
      svg.appendChild(el);
      const len = el.getTotalLength();
      if (!isFinite(len)) continue;
      const n = Math.max(1, Math.ceil(len / spacing));
      const pts: Point[] = [];
      for (let k = 0; k <= n; k++) {
        const p = el.getPointAtLength((len * k) / n);
        pts.push({ x: p.x, y: p.y });
      }
      result.push(pts);
    }
    return result;
  } catch {
    return samplePath(d, spacing);
  } finally {
    svg.remove();
  }
}

/** Split "M..z M..." into independent absolute subpath strings (relative first M is fine). */
export function splitSubpaths(d: string): string[] {
  // Only safe for absolute commands; lesson data is authored in absolute form.
  return d
    .split(/(?=M)/)
    .map((s) => s.trim())
    .filter(Boolean);
}
