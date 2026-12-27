// Stroke rasterisation. Every function draws in document units: callers set the
// context transform so 1 unit = 1 document pixel.
//
// Pens are drawn as quadratic Bézier segments between the midpoints of
// successive input points (classic midpoint smoothing). Each segment carries
// its own width/alpha so pressure changes along the stroke. Rendering is
// incremental: `renderSegment(i)` draws only what point i adds, so live drawing
// and full replays produce the same marks.

import type { Stroke, StrokePoint } from './types';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pressureCurve(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return Math.pow(c, 1.25);
}

/** Line width in document units at pressure `p`; exported so the pen ring shows the same width. */
export function widthFor(s: Pick<Stroke, 'tool' | 'size' | 'pressureWidth'>, p: number, tilt: number): number {
  let w = s.size;
  if (s.pressureWidth) w = s.size * (0.12 + 0.88 * pressureCurve(p));
  if (s.tool === 'pencil' && tilt > 0) w *= 1 + Math.min(tilt, 70) / 70; // tilt the pen to shade wider
  return Math.max(0.35, w);
}

function alphaFor(s: Stroke, p: number): number {
  return s.pressureOpacity ? 0.15 + 0.85 * pressureCurve(p) : 1;
}

const mid = (a: StrokePoint, b: StrokePoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Per-stroke incremental renderer. Feed it the stroke's point list as it grows. */
export class StrokeRenderer {
  private rng: () => number;
  private drawn = 0; // number of points whose segment has been drawn
  private finished = false;

  constructor(private stroke: Stroke) {
    this.rng = mulberry32(stroke.seed);
  }

  /** Draw everything new since the last call. Set final=true on pointer-up. */
  render(ctx: CanvasRenderingContext2D, final = false) {
    const pts = this.stroke.points;
    const n = pts.length;
    if (n === 0 || this.finished) return;
    ctx.save();
    this.setup(ctx);
    if (this.drawn === 0) {
      this.dot(ctx, pts[0]);
      this.drawn = 1;
    }
    // Segment i (1 ≤ i ≤ n-2) runs mid(i-1,i) → mid(i,i+1) with control i.
    while (this.drawn < n - 1) {
      const i = this.drawn;
      const a = i === 1 ? pts[0] : mid(pts[i - 1], pts[i]);
      const b = mid(pts[i], pts[i + 1]);
      this.segment(ctx, a, pts[i], b, pts[i]);
      this.drawn++;
    }
    if (final) {
      if (n >= 2) {
        const a = n === 2 ? pts[0] : mid(pts[n - 2], pts[n - 1]);
        const end = pts[n - 1];
        this.segment(ctx, a, end, end, end);
      }
      this.finished = true;
    }
    ctx.restore();
  }

  private setup(ctx: CanvasRenderingContext2D) {
    const s = this.stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'softEraser' || s.tool === 'hardEraser') {
      ctx.globalCompositeOperation = 'destination-out';
    } else {
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.strokeStyle = s.tool.endsWith('Eraser') ? '#000' : s.color;
    ctx.fillStyle = ctx.strokeStyle;
  }

  private dot(ctx: CanvasRenderingContext2D, p: StrokePoint) {
    const s = this.stroke;
    if (s.tool === 'pencil') return this.grain(ctx, p, p, p);
    if (s.tool === 'softEraser') return this.softStamp(ctx, p.x, p.y, p);
    const w = widthFor(s, p.p, p.tilt);
    ctx.globalAlpha = s.tool === 'hardEraser' ? 1 : alphaFor(s, p.p);
    ctx.beginPath();
    ctx.arc(p.x, p.y, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  private segment(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, c: StrokePoint, b: { x: number; y: number }, pressureSrc: StrokePoint) {
    const s = this.stroke;
    if (s.tool === 'pencil') return this.grain(ctx, a, c, b, pressureSrc);
    if (s.tool === 'softEraser') return this.softSegment(ctx, a, c, b, pressureSrc);
    ctx.globalAlpha = s.tool === 'hardEraser' ? 1 : alphaFor(s, pressureSrc.p);
    ctx.lineWidth = widthFor(s, pressureSrc.p, pressureSrc.tilt);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
    ctx.stroke();
  }

  /** Walk a quadratic curve at a fixed spacing, calling fn at each sample. */
  private walk(a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, spacing: number, fn: (x: number, y: number) => void) {
    const approx = Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y);
    const n = Math.max(1, Math.ceil(approx / Math.max(0.5, spacing)));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const mt = 1 - t;
      fn(mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x, mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y);
    }
  }

  /** Graphite grain: scattered specks that build up with overlapping strokes. */
  private grain(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, src?: StrokePoint) {
    const s = this.stroke;
    const p = src ?? (c as StrokePoint);
    const w = widthFor(s, p.p, p.tilt);
    const r = w / 2;
    const density = s.pressureOpacity ? 0.35 + 0.65 * pressureCurve(p.p) : 1;
    const specks = Math.max(2, Math.round(r * 1.6 * density));
    const rng = this.rng;
    this.walk(a, c, b, Math.max(0.8, r * 0.45), (x, y) => {
      for (let k = 0; k < specks; k++) {
        // Bias specks toward the centre for a soft graphite edge.
        const ang = rng() * Math.PI * 2;
        const dist = r * Math.sqrt(rng()) * (0.55 + 0.45 * rng());
        const sz = 0.7 + rng() * 1.1;
        ctx.globalAlpha = (0.1 + rng() * 0.28) * density;
        ctx.fillRect(x + Math.cos(ang) * dist - sz / 2, y + Math.sin(ang) * dist - sz / 2, sz, sz);
      }
    });
  }

  private softStamp(ctx: CanvasRenderingContext2D, x: number, y: number, p: StrokePoint) {
    const s = this.stroke;
    const r = Math.max(1, widthFor(s, p.p, 0) / 2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.22 * s.opacity * (s.pressureOpacity ? 0.3 + 0.7 * pressureCurve(p.p) : 1);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.6, `rgba(0,0,0,${a * 0.6})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private softSegment(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, c: { x: number; y: number }, b: { x: number; y: number }, p: StrokePoint) {
    const r = widthFor(this.stroke, p.p, 0) / 2;
    this.walk(a, c, b, Math.max(1, r * 0.3), (x, y) => this.softStamp(ctx, x, y, p));
  }
}

/** Render a finished stroke in one go (used for replays and export). */
export function renderStrokeFull(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  new StrokeRenderer(stroke).render(ctx, true);
}
