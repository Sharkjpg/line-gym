// Tablet-first drawing engine.
//
// • Two raster layers (construction, ink) plus a live canvas for the stroke in
//   progress, all sized to the device pixel ratio for crisp lines.
// • Full PointerEvent support: pressure, tilt and getCoalescedEvents() so fast
//   USB-tablet strokes keep every sample, plus light exponential smoothing on
//   top of quadratic midpoint smoothing.
// • Vector history: strokes are kept as data, so undo/redo replays exactly and
//   the canvas stays sharp after resizing. Old history is baked into a bitmap
//   once it falls past the undo limit.

import { StrokeRenderer, renderStrokeFull, widthFor } from './brushes';
import { pickDirection, projectOnLine, Pt, snapDirections } from './perspective';
import { DOC_H, DOC_W, LayerId, LogEntry, PerspectiveGuide, Stroke, StrokePoint, ToolId, TOOL_INFO } from './types';

export const UNDO_LIMIT = 100;
const BAKE_SCALE = 2;

type Op = { kind: 'stroke'; layer: LayerId; stroke: Stroke } | { kind: 'clear'; layer: LayerId; removed: Stroke[]; baked: HTMLCanvasElement | null };

interface LayerState {
  id: LayerId;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  strokes: Stroke[];
  baked: HTMLCanvasElement | null;
  visible: boolean;
  /** Layer alpha in [0, 1], used on screen (CSS) and again when exporting. */
  opacity: number;
}

/** How hard the pen must be pressed: each feel is the exponent put on pen pressure. */
const FEEL_EXPONENT = { soft: 0.6, normal: 1, firm: 1.6 };
export type PressureFeel = keyof typeof FEEL_EXPONENT;

/** Clamp pressure to 0..1, then bend it by the feel; 0 and 1 stay put. */
export function applyPressureFeel(pressure: number, feel: PressureFeel): number {
  return Math.pow(Math.min(1, Math.max(0, pressure)), FEEL_EXPONENT[feel]);
}

export interface BrushState {
  tool: ToolId;
  layer: LayerId;
  color: string;
  size: number;
  opacity: number;
  pressureWidth: boolean;
  pressureOpacity: boolean;
  smoothing: number; // 0–0.9
  /** Pen response curve; omitted means normal. */
  pressureFeel?: PressureFeel;
}

export interface EngineEvents {
  onStrokeEnd?: (stroke: Stroke) => void;
  onStrokeCancel?: () => void; // A stroke was thrown away, so no onStrokeEnd follows.
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  onPointerInfo?: (info: { type: string; pressure: number; tilt: number }) => void;
}

let strokeSeq = 1;

/** Rectangle in paper coordinates. */
export type Bounds = { x: number; y: number; w: number; h: number };

/** Smallest rectangle holding both. */
function unite(a: Bounds, b: Bounds): Bounds {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Grow `box` by every pen point plus half its line width there; eraser strokes add nothing. */
function inkBounds(box: Bounds | null, strokes: Stroke[]): Bounds | null {
  for (const s of strokes) {
    if (TOOL_INFO[s.tool].eraser) continue;
    for (const p of s.points) {
      // widthFor covers pressure and pencil tilt, so this matches the painted width.
      const r = widthFor(s, p.p, p.tilt) / 2;
      const x = Math.min(box?.x ?? Infinity, p.x - r);
      const y = Math.min(box?.y ?? Infinity, p.y - r);
      const right = Math.max(box ? box.x + box.w : -Infinity, p.x + r);
      const bottom = Math.max(box ? box.y + box.h : -Infinity, p.y + r);
      box = { x, y, w: right - x, h: bottom - y };
    }
  }
  return box;
}

export class DrawingEngine {
  readonly layers: Record<LayerId, LayerState>;
  private live: HTMLCanvasElement;
  private liveCtx: CanvasRenderingContext2D;
  private host: HTMLElement;
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;
  /** Canvas view: zoom factor and the document point shown at the top-left corner. */
  private view = { zoom: 1, ox: 0, oy: 0 };
  /** Screen rotation (radians) and fit scale applied to the paper element with CSS. */
  private screen = { rot: 0, scale: 1, flip: false };
  /** Perspective ruler; snapping applies while Shift is held, or always when `snapAlways`. */
  private persp: PerspectiveGuide | null = null;
  private snapAlways = false;
  /** Every committed change in order, for the timelapse (not capped like undo). */
  private log: LogEntry[] = [];
  private ops: Op[] = [];
  /** Ink bounds of each baked bitmap. Keyed by the bitmap, so clear, undo and redo carry them along. */
  private bakedBounds = new WeakMap<HTMLCanvasElement, Bounds | null>();
  private redoStack: Op[] = [];
  private brush: BrushState;
  private events: EngineEvents;

  // In-progress stroke state.
  private active: {
    stroke: Stroke;
    renderer: StrokeRenderer;
    pointerId: number;
    rect: DOMRect;
    sx: number;
    sy: number;
    t0: number;
    target: CanvasRenderingContext2D;
    snap: Snap | null;
    /** Feel read at pen down, so a mid-stroke settings change cannot split a stroke. */
    feel: PressureFeel;
  } | null = null;
  enabled = true;

  constructor(host: HTMLElement, brush: BrushState, events: EngineEvents = {}) {
    this.host = host;
    this.brush = brush;
    this.events = events;
    const make = (cls: string) => {
      const c = document.createElement('canvas');
      c.className = 'lg-layer ' + cls;
      c.style.position = 'absolute';
      c.style.inset = '0';
      c.style.width = '100%';
      c.style.height = '100%';
      c.style.touchAction = 'none';
      c.style.pointerEvents = 'none';
      host.appendChild(c);
      return c;
    };
    const mkLayer = (id: LayerId): LayerState => {
      const canvas = make('lg-' + id);
      return { id, canvas, ctx: canvas.getContext('2d')!, strokes: [], baked: null, visible: true, opacity: 1 };
    };
    this.layers = { construction: mkLayer('construction'), ink: mkLayer('ink') };
    this.live = make('lg-live');
    this.liveCtx = this.live.getContext('2d')!;
    // Keep the live canvas above the layer it is drawing to.
    this.live.style.zIndex = '5';
    this.layers.ink.canvas.style.zIndex = '4';
    this.layers.construction.canvas.style.zIndex = '2';

    host.style.touchAction = 'none';
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onUp);
    host.addEventListener('lostpointercapture', this.onUp);
    host.addEventListener('contextmenu', this.preventDefault);
  }

  destroy() {
    const h = this.host;
    h.removeEventListener('pointerdown', this.onDown);
    h.removeEventListener('pointermove', this.onMove);
    h.removeEventListener('pointerup', this.onUp);
    h.removeEventListener('pointercancel', this.onUp);
    h.removeEventListener('lostpointercapture', this.onUp);
    h.removeEventListener('contextmenu', this.preventDefault);
    for (const l of Object.values(this.layers)) l.canvas.remove();
    this.live.remove();
  }

  private preventDefault = (e: Event) => e.preventDefault();

  setBrush(b: Partial<BrushState>) {
    this.brush = { ...this.brush, ...b };
  }

  /** Called whenever the paper element changes CSS size. */
  resize(cssW: number, cssH: number) {
    const dpr = window.devicePixelRatio || 1;
    if (cssW === this.cssW && cssH === this.cssH && dpr === this.dpr) return;
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = dpr;
    const pw = Math.round(this.cssW * dpr);
    const ph = Math.round(this.cssH * dpr);
    for (const c of [this.layers.construction.canvas, this.layers.ink.canvas, this.live]) {
      c.width = pw;
      c.height = ph;
    }
    this.redrawAll();
  }

  /** Zoom and pan the canvas. Strokes are vectors, so they redraw sharp at any zoom. */
  setView(zoom: number, ox: number, oy: number) {
    const v = this.view;
    if (v.zoom === zoom && v.ox === ox && v.oy === oy) return;
    this.view = { zoom, ox, oy };
    if (!this.active) this.redrawAll();
  }

  /** Rotation (degrees), scale and horizontal mirror the paper element is drawn with, so pen input maps back correctly. */
  setScreenTransform(rotDeg: number, scale: number, flip = false) {
    this.screen = { rot: (rotDeg * Math.PI) / 180, scale: scale || 1, flip };
  }

  /** The rotation (radians), scale and mirror last set above: how the user currently sees the page. */
  screenTransform() {
    return this.screen;
  }

  setPerspective(g: PerspectiveGuide | null, snapAlways = false) {
    this.persp = g && g.vps.length ? g : null;
    this.snapAlways = snapAlways;
  }

  private docTransform(ctx: CanvasRenderingContext2D) {
    const { zoom, ox, oy } = this.view;
    const sx = (this.cssW / DOC_W) * this.dpr * zoom;
    const sy = (this.cssH / DOC_H) * this.dpr * zoom;
    ctx.setTransform(sx, 0, 0, sy, -ox * sx, -oy * sy);
  }

  /** Clear a whole canvas regardless of its current zoom transform. */
  private clearAll(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  // ───────────── input ─────────────

  private toDoc(e: PointerEvent, rect: DOMRect) {
    const { zoom, ox, oy } = this.view;
    // Undo the paper's CSS rotation, scale and mirror around its centre.
    const { lx: rx, ly: ry } = screenToLocal(e.clientX - (rect.left + rect.width / 2), e.clientY - (rect.top + rect.height / 2), this.screen);
    const lx = rx + this.cssW / 2;
    const ly = ry + this.cssH / 2;
    return {
      x: ox + (lx / this.cssW) * (DOC_W / zoom),
      y: oy + (ly / this.cssH) * (DOC_H / zoom),
    };
  }

  private pointFrom(e: PointerEvent, rect: DOMRect, feel: PressureFeel): StrokePoint {
    const { x, y } = this.toDoc(e, rect);
    // Mouse (and pens that report nothing) fall back to full pressure.
    let p = e.pointerType === 'pen' ? e.pressure : 1;
    if (e.pointerType === 'pen' && p === 0) p = 0.05;
    // Pen only, and only here on entry: stored points are final, so replays never re-curve them.
    if (e.pointerType === 'pen') p = applyPressureFeel(p, feel);
    if (e.pointerType === 'touch') p = e.pressure > 0 && e.pressure !== 0.5 ? e.pressure : 1;
    const tx = e.tiltX || 0;
    const ty = e.tiltY || 0;
    const tilt = Math.min(90, Math.hypot(tx, ty));
    return { x, y, p, tilt };
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    // Middle / right button (or a pen's barrel button) pans the view instead of drawing.
    if (e.pointerType === 'mouse' ? e.button !== 0 : e.button === 1 || e.button === 2) return;
    if (this.active) return;
    // Ruler handles and other on-paper controls are not drawing surfaces.
    if ((e.target as Element | null)?.closest?.('[data-lg-nodraw]')) return;
    const layer = this.layers[this.brush.layer];
    if (!layer.visible) return;
    e.preventDefault();
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best effort */
    }
    const rect = this.host.getBoundingClientRect();
    const b = this.brush;
    const info = TOOL_INFO[b.tool];
    const stroke: Stroke = {
      id: strokeSeq++,
      tool: b.tool,
      layer: b.layer,
      color: b.color,
      size: b.size,
      opacity: b.opacity,
      pressureWidth: b.pressureWidth,
      pressureOpacity: b.pressureOpacity,
      seed: (Math.random() * 2 ** 31) | 0,
      points: [],
      at: Date.now(),
    };
    // With both pressure toggles off, keep raw pressure so strokes look as they always did.
    const feel = (b.pressureWidth || b.pressureOpacity ? b.pressureFeel : undefined) ?? 'normal';
    const p = this.pointFrom(e, rect, feel);
    p.t = 0;
    stroke.points.push(p);
    // Erasers act directly on the layer; pens draw to the live canvas first so
    // their opacity is applied once, evenly, when the stroke is committed.
    const target = info.eraser ? layer.ctx : this.liveCtx;
    if (!info.eraser) {
      // The live canvas is not inside the layer canvas, so fold the layer alpha in here
      // to make the stroke look the same while drawing as after it is committed.
      this.live.style.opacity = String(b.opacity * layer.opacity);
      this.live.style.zIndex = b.layer === 'ink' ? '5' : '3';
      this.live.style.display = '';
      this.clearAll(this.liveCtx);
      this.docTransform(this.liveCtx);
    } else {
      this.docTransform(layer.ctx);
    }
    const snapping = !!this.persp && !info.eraser && (this.snapAlways || e.shiftKey);
    const snap: Snap | null = snapping ? { s: { x: p.x, y: p.y }, dirs: snapDirections(this.persp!, p), dir: null, locked: false } : null;
    this.active = { stroke, renderer: new StrokeRenderer(stroke), pointerId: e.pointerId, rect, sx: p.x, sy: p.y, t0: e.timeStamp, target, snap, feel };
    this.active.renderer.render(target);
    this.events.onPointerInfo?.({ type: e.pointerType, pressure: p.p, tilt: p.tilt });
  };

  private onMove = (e: PointerEvent) => {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    e.preventDefault();
    const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    const list = evs.length ? evs : [e];
    const k = this.brush.smoothing;
    let redirected = false;
    for (const ce of list) {
      const raw = this.pointFrom(ce, a.rect, a.feel);
      // Exponential stabiliser: trails the pen slightly for silky lines.
      a.sx += (raw.x - a.sx) * (1 - k);
      a.sy += (raw.y - a.sy) * (1 - k);
      const last = a.stroke.points[a.stroke.points.length - 1];
      const pt: StrokePoint = { x: a.sx, y: a.sy, p: raw.p, tilt: raw.tilt, t: Math.max(0, ce.timeStamp - a.t0) };
      if (a.snap) {
        const before = a.snap.dir;
        if (!this.snapPoint(a.snap, pt, raw)) continue;
        if (before && a.snap.dir !== before) redirected = true;
      }
      if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.35) {
        last.p = Math.max(last.p, pt.p);
        continue;
      }
      a.stroke.points.push(pt);
    }
    if (redirected && a.snap?.dir) {
      // The stroke changed which ruler line it follows: re-project what is drawn and repaint it.
      const { s: s0, dir } = a.snap;
      for (const q of a.stroke.points) Object.assign(q, projectOnLine(s0, dir, q));
      this.clearAll(this.liveCtx);
      this.docTransform(this.liveCtx);
      a.renderer = new StrokeRenderer(a.stroke);
    }
    a.renderer.render(a.target);
    const lp = a.stroke.points[a.stroke.points.length - 1];
    this.events.onPointerInfo?.({ type: e.pointerType, pressure: lp.p, tilt: lp.tilt });
  };

  private onUp = (e: PointerEvent) => {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    this.active = null;
    if (e.type === 'pointerup') {
      // Catch the smoothed line up with the pen's final position.
      const raw = this.pointFrom(e, a.rect, a.feel);
      raw.t = Math.max(last0(a.stroke).t ?? 0, e.timeStamp - a.t0);
      const last = a.stroke.points[a.stroke.points.length - 1];
      if (a.snap?.dir) Object.assign(raw, projectOnLine(a.snap.s, a.snap.dir, raw));
      const ok = !a.snap || !!a.snap.dir;
      if (ok && Math.hypot(raw.x - last.x, raw.y - last.y) > 0.5) a.stroke.points.push({ ...raw, p: last.p });
    }
    a.renderer.render(a.target, true);
    const layer = this.layers[a.stroke.layer];
    if (!TOOL_INFO[a.stroke.tool].eraser) {
      // Commit the live canvas onto the layer at the stroke's opacity.
      const ctx = layer.ctx;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = a.stroke.opacity;
      ctx.drawImage(this.live, 0, 0);
      ctx.restore();
      this.liveCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.liveCtx.clearRect(0, 0, this.live.width, this.live.height);
    }
    layer.strokes.push(a.stroke);
    this.pushOp({ kind: 'stroke', layer: layer.id, stroke: a.stroke });
    this.events.onStrokeEnd?.(a.stroke);
  };

  /**
   * Lock a snapping stroke to a ruler line once the pen shows a direction, then
   * project `pt` onto it. Returns false while the direction is still undecided.
   */
  private snapPoint(snap: Snap, pt: StrokePoint, raw: StrokePoint): boolean {
    if (!snap.locked) {
      // Until the pen has travelled a little way, keep re-reading the direction so an
      // early wobble doesn't pick the wrong line.
      const move = { x: raw.x - snap.s.x, y: raw.y - snap.s.y };
      const dist = Math.hypot(move.x, move.y);
      if (dist < 10 / this.view.zoom && !snap.dir) return false;
      if (dist >= 10 / this.view.zoom) snap.dir = pickDirection(snap.dirs, move);
      if (dist > 70 / this.view.zoom) snap.locked = true;
    }
    if (!snap.dir) return true;
    const q = projectOnLine(snap.s, snap.dir, pt);
    pt.x = q.x;
    pt.y = q.y;
    return true;
  }

  /** Cancel the stroke in progress (e.g., when switching modes mid-stroke). */
  cancelActive() {
    if (!this.active) return;
    const layerId = this.active.stroke.layer;
    this.active = null;
    this.liveCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.liveCtx.clearRect(0, 0, this.live.width, this.live.height);
    this.redrawLayer(layerId);
    this.events.onStrokeCancel?.(); // Lets a held E stop waiting for pen up.
  }

  // ───────────── history ─────────────

  private logFor(op: Op): LogEntry {
    return op.kind === 'stroke' ? { kind: 'stroke', stroke: op.stroke } : { kind: 'clear', layer: op.layer, at: Date.now() };
  }

  /** The drawing's history so far, oldest first, for the timelapse. */
  timelapse(): LogEntry[] {
    return this.log.slice();
  }

  private pushOp(op: Op) {
    this.ops.push(op);
    this.log.push(this.logFor(op));
    this.redoStack = [];
    while (this.ops.length > UNDO_LIMIT) this.commitOldest();
    this.emitHistory();
  }

  private commitOldest() {
    const op = this.ops.shift()!;
    if (op.kind !== 'stroke') return; // an old clear simply can no longer be undone
    const layer = this.layers[op.layer];
    const idx = layer.strokes.indexOf(op.stroke);
    if (idx !== 0) return; // already removed by a later clear
    layer.strokes.shift();
    if (!layer.baked) {
      layer.baked = document.createElement('canvas');
      layer.baked.width = DOC_W * BAKE_SCALE;
      layer.baked.height = DOC_H * BAKE_SCALE;
    }
    const bctx = layer.baked.getContext('2d')!;
    bctx.setTransform(BAKE_SCALE, 0, 0, BAKE_SCALE, 0, 0);
    this.paintStroke(bctx, op.stroke);
    // The stroke leaves the vector list here, so remember where it was painted.
    this.bakedBounds.set(layer.baked, inkBounds(this.bakedBounds.get(layer.baked) ?? null, [op.stroke]));
  }

  private emitHistory() {
    this.events.onHistoryChange?.(this.ops.length > 0, this.redoStack.length > 0);
  }

  canUndo() {
    return this.ops.length > 0;
  }
  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (this.active) return;
    const op = this.ops.pop();
    if (!op) return;
    const layer = this.layers[op.layer];
    if (op.kind === 'stroke') {
      const i = layer.strokes.lastIndexOf(op.stroke);
      if (i >= 0) layer.strokes.splice(i, 1);
    } else {
      layer.strokes = op.removed.concat(layer.strokes);
      layer.baked = op.baked;
    }
    this.redoStack.push(op);
    this.log.pop();
    this.redrawLayer(op.layer);
    this.emitHistory();
  }

  redo() {
    if (this.active) return;
    const op = this.redoStack.pop();
    if (!op) return;
    const layer = this.layers[op.layer];
    if (op.kind === 'stroke') {
      layer.strokes.push(op.stroke);
    } else {
      op.removed = layer.strokes;
      op.baked = layer.baked;
      layer.strokes = [];
      layer.baked = null;
    }
    this.ops.push(op);
    this.log.push(this.logFor(op));
    this.redrawLayer(op.layer);
    this.emitHistory();
  }

  clearLayer(id: LayerId) {
    const layer = this.layers[id];
    if (layer.strokes.length === 0 && !layer.baked) return;
    const op: Op = { kind: 'clear', layer: id, removed: layer.strokes, baked: layer.baked };
    layer.strokes = [];
    layer.baked = null;
    this.pushOp(op);
    this.redrawLayer(id);
  }

  /** Wipe both layers and history (new sketch). */
  reset() {
    this.cancelActive();
    for (const l of Object.values(this.layers)) {
      l.strokes = [];
      l.baked = null;
    }
    this.ops = [];
    this.redoStack = [];
    this.log = [];
    this.redrawAll();
    this.emitHistory();
  }

  // ───────────── rendering ─────────────

  /** Pens are rendered to a scratch canvas and composited at their opacity, as when drawn live. */
  private scratch: HTMLCanvasElement | null = null;

  private paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
    if (TOOL_INFO[stroke.tool].eraser) {
      renderStrokeFull(ctx, stroke);
      return;
    }
    const target = ctx.canvas;
    if (!this.scratch) this.scratch = document.createElement('canvas');
    const sc = this.scratch;
    if (sc.width !== target.width || sc.height !== target.height) {
      sc.width = target.width;
      sc.height = target.height;
    }
    const sctx = sc.getContext('2d')!;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, sc.width, sc.height);
    sctx.setTransform(ctx.getTransform());
    renderStrokeFull(sctx, stroke);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = stroke.opacity;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(sc, 0, 0);
    ctx.restore();
  }

  private renderLayerInto(ctx: CanvasRenderingContext2D, layer: LayerState) {
    if (layer.baked) {
      ctx.save();
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(layer.baked, 0, 0, DOC_W, DOC_H);
      ctx.restore();
    }
    for (const s of layer.strokes) this.paintStroke(ctx, s);
  }

  redrawLayer(id: LayerId) {
    const layer = this.layers[id];
    const ctx = layer.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
    this.docTransform(ctx);
    this.renderLayerInto(ctx, layer);
  }

  redrawAll() {
    this.redrawLayer('construction');
    this.redrawLayer('ink');
  }

  setLayerVisible(id: LayerId, visible: boolean) {
    this.layers[id].visible = visible;
    this.layers[id].canvas.style.display = visible ? '' : 'none';
  }

  setLayerOpacity(id: LayerId, opacity: number) {
    // Clamp first: canvas globalAlpha silently ignores out-of-range values, which would break export.
    const clamped = Math.min(1, Math.max(0, opacity));
    // Remember it for exportCanvas, which draws the bitmaps and never sees CSS.
    this.layers[id].opacity = clamped;
    this.layers[id].canvas.style.opacity = String(clamped);
    // A pen stroke in progress on this layer previews on the live canvas, so update it too.
    // Erasers are skipped: they draw straight onto the layer canvas and never use the live one.
    const a = this.active;
    if (a && a.stroke.layer === id && !TOOL_INFO[a.stroke.tool].eraser) {
      // Use the stroke's own opacity: the brush may have changed since the pen went down.
      this.live.style.opacity = String(a.stroke.opacity * clamped);
    }
  }

  // ───────────── queries ─────────────

  /** Non-eraser strokes still on the paper with id >= since (used for scoring). */
  strokesSince(since: number): Stroke[] {
    const out: Stroke[] = [];
    for (const l of Object.values(this.layers))
      for (const s of l.strokes) if (s.id >= since && !TOOL_INFO[s.tool].eraser) out.push(s);
    return out.sort((a, b) => a.id - b.id);
  }

  /** Box around the pen ink still on either layer, cut to the page; null when there is none. Read only. */
  drawnBounds(): Bounds | null {
    let box: Bounds | null = null;
    for (const l of Object.values(this.layers)) {
      // Strokes past the undo limit live only in the baked bitmap, so start from its bounds.
      const b = l.baked && this.bakedBounds.get(l.baked);
      if (b) box = box ? unite(box, b) : b;
      box = inkBounds(box, l.strokes);
    }
    // Neither a baked bitmap nor a pen stroke gave a box, so there is nothing to frame.
    if (!box) return null;
    // A captured pen can leave the page; ink out there is invisible and must not count.
    const [x, y] = [Math.max(0, box.x), Math.max(0, box.y)];
    const [w, h] = [Math.min(DOC_W, box.x + box.w) - x, Math.min(DOC_H, box.y + box.h) - y];
    return w > 0 && h > 0 ? { x, y, w, h } : null;
  }

  /** Id the next stroke will get. */
  nextStrokeId() {
    return strokeSeq;
  }

  isEmpty() {
    return Object.values(this.layers).every((l) => l.strokes.length === 0 && !l.baked);
  }

  /**
   * Render the drawing at `scale` × document size.
   * Construction layer is included only if requested and visible.
   * `transparent` (default false) leaves the paper unfilled, even when a background colour is given.
   */
  exportCanvas(opts: { scale?: number; background?: string | null; includeConstruction?: boolean; transparent?: boolean } = {}): HTMLCanvasElement {
    const scale = opts.scale ?? 2;
    const out = document.createElement('canvas');
    out.width = DOC_W * scale;
    out.height = DOC_H * scale;
    const ctx = out.getContext('2d')!;
    // Only the paper fill depends on the flag. Erasers cut alpha inside each layer bitmap, so erased areas stay see-through.
    if (opts.background && !opts.transparent) {
      ctx.fillStyle = opts.background;
      ctx.fillRect(0, 0, out.width, out.height);
    }
    const order: LayerId[] = opts.includeConstruction === false ? ['ink'] : ['construction', 'ink'];
    for (const id of order) {
      const layer = this.layers[id];
      if (!layer.visible) continue;
      const tmp = document.createElement('canvas');
      tmp.width = out.width;
      tmp.height = out.height;
      const tctx = tmp.getContext('2d')!;
      tctx.setTransform(scale, 0, 0, scale, 0, 0);
      this.renderLayerInto(tctx, layer);
      // Composite at the layer's on-screen alpha; save/restore keeps it off the next layer.
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
    }
    return out;
  }
}

const last0 = (s: Stroke) => s.points[s.points.length - 1];

interface Snap {
  s: Pt;
  dirs: Pt[];
  dir: Pt | null;
  locked: boolean;
}

/**
 * Inverse of the paper's CSS `rotate(rot) scale(scale) [scaleX(-1)]`: a screen offset from the paper's centre
 * becomes an offset in unrotated, unmirrored paper pixels.
 */
export function screenToLocal(dx: number, dy: number, t: { rot: number; scale: number; flip: boolean }) {
  const c = Math.cos(t.rot);
  const s = Math.sin(t.rot);
  const lx = (dx * c + dy * s) / t.scale;
  const ly = (-dx * s + dy * c) / t.scale;
  return { lx: t.flip ? -lx : lx, ly };
}
