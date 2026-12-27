import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DrawingEngine, BrushState, EngineEvents, screenToLocal } from '../engine/DrawingEngine';
import { guideFor } from '../engine/perspective';
import { DOC_H, DOC_W } from '../engine/types';
import type { PerspectiveSettings } from '../store/settings';
import { parsePath, Point, sampleSvgPathDom } from '../scoring/path';
import { demoPrefix } from '../modes/guideDemo';
import { Icon } from './Icon';
import { brushRing } from './brushRing';

export interface RefView {
  opacity: number;
  scale: number;
  x: number;
  y: number;
  flip: boolean;
  gray: boolean;
  contrast: boolean;
  invert: boolean;
}

export interface ActiveRef {
  id: string;
  title: string;
  url: string;
  svg?: string;
  credit?: string;
}

/** Canvas zoom: `ox`, `oy` are the document point shown at the top-left of the paper. */
export interface CanvasView {
  zoom: number;
  ox: number;
  oy: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;
export const FIT_VIEW: CanvasView = { zoom: 1, ox: 0, oy: 0 };

/** Keep the zoom in range and the paper covering the whole view. */
export function clampView(v: CanvasView): CanvasView {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom));
  const maxX = DOC_W - DOC_W / zoom;
  const maxY = DOC_H - DOC_H / zoom;
  return { zoom, ox: Math.max(0, Math.min(maxX, v.ox)), oy: Math.max(0, Math.min(maxY, v.oy)) };
}

/**
 * Decide what a drag on the stage does: move the reference, pan the zoomed page, or neither (draw).
 * The split pane shows the reference fixed (flip only), so there is nothing to move there and Space pans instead.
 */
export function stagePointerMode(s: { hasRef: boolean; split: boolean; moveRefBtn: boolean; spaceHeld: boolean; zoom: number }) {
  // Only the overlaid reference follows the reference offset and scale.
  const canMoveRef = s.hasRef && !s.split;
  // The toolbar toggle and held Space both ask to move it; a toggle left on is ignored while split.
  const moveRef = (s.moveRefBtn || s.spaceHeld) && canMoveRef;
  // Space falls back to panning, which only has somewhere to go once zoomed in.
  const panMode = s.spaceHeld && !canMoveRef && s.zoom > 1;
  return { moveRef, panMode };
}

/**
 * Pan by a movement given in screen pixels, so it follows the screen axes even when the paper is rotated or flipped.
 * A positive delta moves the view towards that side of the screen; `kz` is paper pixels per document unit.
 */
export function panViewByScreenDelta(
  view: CanvasView,
  screenDx: number,
  screenDy: number,
  kz: number,
  screen: { rot: number; scale: number; flip: boolean },
): CanvasView {
  // Undo the paper's CSS transform to get the movement along the paper's own axes.
  const { lx, ly } = screenToLocal(screenDx, screenDy, screen);
  // Convert paper pixels to document units, then keep the paper covering the view.
  return clampView({ ...view, ox: view.ox + lx / kz, oy: view.oy + ly / kz });
}

/** Zoom by `factor` keeping the document point under (fx, fy) — fractions of the paper — fixed. */
export function zoomAround(v: CanvasView, factor: number, fx = 0.5, fy = 0.5): CanvasView {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom * factor));
  const dx = v.ox + (fx * DOC_W) / v.zoom;
  const dy = v.oy + (fy * DOC_H) / v.zoom;
  return clampView({ zoom, ox: dx - (fx * DOC_W) / zoom, oy: dy - (fy * DOC_H) / zoom });
}

/** Normalise an angle to -180…180 degrees. */
export const normAngle = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** Scale that keeps a w × h page rotated by `deg` inside an availW × availH box. */
export function rotationFit(w: number, h: number, deg: number, availW: number, availH: number): number {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const sn = Math.abs(Math.sin(r));
  return Math.min(1, availW / (w * c + h * sn), availH / (w * sn + h * c));
}

const VP_COLORS = ['#f59e0b', '#a78bfa', '#34d399'];

export interface SheetLayers {
  construction: boolean;
  forms: boolean;
  contour: boolean;
}

export interface Guides {
  active?: string;
  done: string[];
  /** Optional faint full preview (e.g. the finished drawing). */
  ghost?: string;
}

interface Props {
  brush: BrushState;
  events: EngineEvents;
  onEngine: (e: DrawingEngine | null) => void;
  activeRef: ActiveRef | null;
  refView: RefView;
  onRefView: (v: RefView) => void;
  refVisible: boolean;
  sheetLayers: SheetLayers;
  split: boolean;
  grid: boolean;
  guides: Guides;
  /** Guide stretches the last scored lesson stroke left out, in document coordinates. */
  missed?: Point[][];
  guidesHidden: boolean;
  /** performance.now() when "Show me" was clicked; null when no demo is playing. */
  demoStart: number | null;
  onDemoDone: () => void;
  moveRef: boolean;
  /** Space held with no reference loaded: drag pans the zoomed canvas. */
  panMode: boolean;
  view: CanvasView;
  onView: (v: CanvasView) => void;
  /** Canvas rotation in degrees (view only; strokes keep their page coordinates). */
  rotation: number;
  /** Mirror the canvas view horizontally (view only). */
  flipped: boolean;
  onFlip: () => void;
  onRotation: (deg: number) => void;
  perspective: PerspectiveSettings;
  onVanishingPoints: (vps: { x: number; y: number }[]) => void;
  layerVisible: { construction: boolean; ink: boolean };
  constructionOpacity: number;
  topOverlay?: React.ReactNode;
  bottomOverlay?: React.ReactNode;
}

/** Draws the guide from start to end over 2 seconds, inside the guide SVG. It only renders, so ink, history and exports never see it. */
function GuideDemo({ d, start, width, onDone }: { d: string; start: number; width: number; onDone: () => void }) {
  // Same sampler and spacing as scoring.
  const points = useMemo(() => sampleSvgPathDom(d, 6), [d]);
  const [fraction, setFraction] = useState(0);
  useEffect(() => {
    let raf = 0;
    // Runs once per animation frame: turns the elapsed time into the fraction of the guide to draw.
    const tick = () => {
      // Timed from the click, so hiding the guides (V) and showing them again does not replay it.
      const f = (performance.now() - start) / 2000;
      setFraction(f);
      // Keep animating until the end, then ask the owner to remove the demo.
      if (f < 1) raf = requestAnimationFrame(tick);
      else onDone();
    };
    raf = requestAnimationFrame(tick);
    // Unmounting or restarting cancels the pending frame.
    return () => cancelAnimationFrame(raf);
  }, [start, onDone]);
  // One solid pink line per subpath, to stand out from the dashed cyan guide.
  return (
    <>
      {demoPrefix(points, fraction).map((pts, i) => (
        <polyline key={i} points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="#f472b6" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </>
  );
}

function refFilter(v: RefView) {
  const f: string[] = [];
  if (v.gray) f.push('grayscale(1)');
  if (v.contrast) f.push('contrast(1.9) brightness(1.05)');
  if (v.invert) f.push('invert(1)');
  return f.join(' ') || 'none';
}

function RefContent({ r, view, sheetLayers, k, inPane }: { r: ActiveRef; view: RefView; sheetLayers: SheetLayers; k: number; inPane?: boolean }) {
  const transform = inPane
    ? `scaleX(${view.flip ? -1 : 1})`
    : `translate(${view.x * k}px, ${view.y * k}px) scale(${view.scale}) scaleX(${view.flip ? -1 : 1})`;
  const style: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    transform,
    transformOrigin: 'center',
    filter: refFilter(view),
    pointerEvents: 'none',
  };
  if (r.svg) {
    return (
      <div
        className="sheet-host"
        style={style}
        data-hide-construction={!sheetLayers.construction}
        data-hide-forms={!sheetLayers.forms}
        data-hide-contour={!sheetLayers.contour}
        dangerouslySetInnerHTML={{ __html: r.svg }}
      />
    );
  }
  return <img src={r.url} alt={r.title} draggable={false} style={{ ...style, objectFit: 'contain' }} />;
}

/**
 * Construction grid in document space: 100-unit squares, midlines, diagonals and thirds.
 * `kz` is screen pixels per document unit (divides stroke widths); `patternId` must be unique per page,
 * because `url(#id)` resolves against the whole document and the split view draws two grids.
 */
function GridOverlay({ kz, patternId }: { kz: number; patternId: string }) {
  return (
    <svg className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }} width="100%" height="100%" viewBox={`0 0 ${DOC_W} ${DOC_H}`} preserveAspectRatio="none">
      <defs>
        <pattern id={patternId} width="100" height="100" patternUnits="userSpaceOnUse">
          <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(34,211,238,0.16)" strokeWidth={1 / kz} />
        </pattern>
      </defs>
      {/* Fill the page with the repeating 100-unit squares. */}
      <rect width={DOC_W} height={DOC_H} fill={`url(#${patternId})`} />
      {/* Midlines and corner-to-corner diagonals. */}
      <path d={`M ${DOC_W / 2} 0 V ${DOC_H} M 0 ${DOC_H / 2} H ${DOC_W} M 0 0 L ${DOC_W} ${DOC_H} M ${DOC_W} 0 L 0 ${DOC_H}`} stroke="rgba(34,211,238,0.28)" strokeWidth={1.2 / kz} fill="none" />
      {/* Rule-of-thirds lines. */}
      <path d={`M ${DOC_W / 3} 0 V ${DOC_H} M ${(DOC_W * 2) / 3} 0 V ${DOC_H} M 0 ${DOC_H / 3} H ${DOC_W} M 0 ${(DOC_H * 2) / 3} H ${DOC_W}`} stroke="rgba(245,158,11,0.18)" strokeWidth={1 / kz} fill="none" />
    </svg>
  );
}

export function Stage(p: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DrawingEngine | null>(null);
  const [box, setBox] = useState({ w: 800, h: 500 });
  const [paper, setPaper] = useState({ w: 800, h: 500 });
  const [avail, setAvail] = useState({ w: 800, h: 500 });

  // Measure available space.
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const splitActive = p.split && !!p.activeRef;
  useLayoutEffect(() => {
    const pad = box.w < 700 ? 8 : 16;
    const availW = (splitActive ? box.w / 2 : box.w) - pad * 2;
    const availH = box.h - pad * 2;
    const s = Math.max(0.05, Math.min(availW / DOC_W, availH / DOC_H));
    setAvail({ w: availW, h: availH });
    setPaper({ w: Math.floor(DOC_W * s), h: Math.floor(DOC_H * s) });
  }, [box, splitActive]);

  // Create the engine once.
  const eventsRef = useRef(p.events);
  eventsRef.current = p.events;
  useEffect(() => {
    const eng = new DrawingEngine(paperRef.current!, p.brush, {
      onStrokeEnd: (s) => eventsRef.current.onStrokeEnd?.(s),
      onHistoryChange: (u, r) => eventsRef.current.onHistoryChange?.(u, r),
      onPointerInfo: (i) => eventsRef.current.onPointerInfo?.(i),
    });
    engineRef.current = eng;
    p.onEngine(eng);
    return () => {
      eng.destroy();
      engineRef.current = null;
      p.onEngine(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => engineRef.current?.resize(paper.w, paper.h), [paper]);
  useEffect(() => {
    const onDpr = () => engineRef.current?.resize(paper.w, paper.h);
    window.addEventListener('resize', onDpr);
    return () => window.removeEventListener('resize', onDpr);
  }, [paper]);
  useEffect(() => engineRef.current?.setBrush(p.brush), [p.brush]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setLayerVisible('construction', p.layerVisible.construction);
    e.setLayerVisible('ink', p.layerVisible.ink);
    e.setLayerOpacity('construction', p.constructionOpacity);
  }, [p.layerVisible, p.constructionOpacity]);
  useEffect(() => {
    if (engineRef.current) engineRef.current.enabled = !p.moveRef && !p.panMode;
  }, [p.moveRef, p.panMode]);

  // Rotation: the paper element is rotated with CSS and shrunk just enough to stay fully visible.
  const rot = p.rotation;
  const rotScale = rot === 0 ? 1 : rotationFit(paper.w, paper.h, rot, avail.w, avail.h);
  const flipped = p.flipped;
  useEffect(() => engineRef.current?.setScreenTransform(rot, rotScale, flipped), [rot, rotScale, flipped]);
  const paperTransform = rot || flipped ? `${rot ? `rotate(${rot}deg) scale(${rotScale}) ` : ''}${flipped ? 'scaleX(-1)' : ''}`.trim() : undefined;

  const persp = p.perspective;
  const perspVps = useMemo(() => persp.vps.slice(0, persp.count), [persp.vps, persp.count]);
  useEffect(() => {
    engineRef.current?.setPerspective(persp.on ? guideFor(persp.count, persp.vps) : null, persp.always);
  }, [persp.on, persp.count, persp.vps, persp.always]);

  // Push the zoom to the engine once per frame (strokes are re-rendered as vectors).
  const viewRef = useRef(p.view);
  viewRef.current = p.view;
  const rafRef = useRef(0);
  useEffect(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const v = viewRef.current;
      engineRef.current?.setView(v.zoom, v.ox, v.oy);
    });
  }, [p.view]);
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const k = paper.w / DOC_W;
  const z = p.view.zoom;
  const kz = k * z;

  // The paper's current CSS transform (rotation in radians), shared by pointer mapping and panning.
  const screen = { rot: (rot * Math.PI) / 180, scale: rotScale, flip: flipped };

  /** Screen point → unrotated paper pixels. */
  const toLocal = (cx: number, cy: number) => {
    const r = paperRef.current!.getBoundingClientRect();
    return deltaToLocal(cx - (r.left + r.width / 2), cy - (r.top + r.height / 2), paper.w / 2, paper.h / 2);
  };
  /** Screen movement → paper-pixel movement (plus an optional origin). */
  const deltaToLocal = (dx: number, dy: number, x0 = 0, y0 = 0) => {
    const l = screenToLocal(dx, dy, screen);
    return { x: l.lx + x0, y: l.ly + y0 };
  };
  const toDoc = (cx: number, cy: number) => {
    const l = toLocal(cx, cy);
    return { x: p.view.ox + l.x / kz, y: p.view.oy + l.y / kz };
  };

  // Reference pan / zoom while in move mode.
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const onMoveDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: p.refView.x, vy: p.refView.y };
  };
  const onMoveMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const m = deltaToLocal(e.clientX - d.x, e.clientY - d.y);
    p.onRefView({ ...p.refView, x: d.vx + m.x / kz, y: d.vy + m.y / kz });
  };
  const onMoveUp = () => (drag.current = null);

  // Canvas pan: Space-drag (no reference), middle / right button or a pen's barrel button.
  const pan = useRef<{ id: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const [panning, setPanning] = useState(false);
  // Id of the pointer that is down drawing, or null while hovering.
  const [strokeId, setStrokeId] = useState<number | null>(null);
  const startPan = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: p.view.ox, oy: p.view.oy };
    setPanning(true);
  };
  const onPaperDownCapture = (e: React.PointerEvent) => {
    if (p.moveRef) return;
    const panButton = e.button === 1 || e.button === 2;
    // Not a pan gesture: note a primary-button press as a stroke and leave the event to the drawing surface.
    if (!panButton && !p.panMode) {
      // Primary button or pen tip: a stroke starts. The first pointer down stays the owner.
      if (e.button === 0) setStrokeId((id) => id ?? e.pointerId);
      return;
    }
    e.preventDefault();
    startPan(e);
  };
  const onPanMove = (e: React.PointerEvent) => {
    const d = pan.current;
    if (!d || e.pointerId !== d.id) return;
    // Measure from where the drag started; negate because the paper follows the pointer, so the view moves the other way.
    p.onView(panViewByScreenDelta({ ...p.view, ox: d.ox, oy: d.oy }, d.x - e.clientX, d.y - e.clientY, kz, screen));
  };
  const endPan = (e: React.PointerEvent) => {
    // Lift or cancel also ends the stroke, but only for its own pointer, so a resting palm changes nothing.
    setStrokeId((id) => (id === e.pointerId ? null : id));
    if (pan.current && e.pointerId === pan.current.id) {
      pan.current = null;
      setPanning(false);
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (p.moveRef) {
      const s = Math.max(0.1, Math.min(8, p.refView.scale * Math.pow(1.1, -e.deltaY / 100)));
      p.onRefView({ ...p.refView, scale: s });
      return;
    }
    // Scroll to zoom around the pointer; Shift-scroll pans sideways on screen.
    if (e.shiftKey) {
      // Some systems report a Shift-scroll as deltaX instead of deltaY, so accept either.
      p.onView(panViewByScreenDelta(p.view, e.deltaY || e.deltaX, 0, kz, screen));
      return;
    }
    const factor = Math.pow(1.0015, -e.deltaY);
    const l = toLocal(e.clientX, e.clientY);
    p.onView(zoomAround(p.view, factor, l.x / paper.w, l.y / paper.h));
  };

  // Brush ring: follows the pen at the tool's width; brushRing decides its size, colour and visibility.
  const cursorRef = useRef<HTMLDivElement>(null);
  const ring = brushRing(p.brush, kz, rotScale, strokeId !== null);
  // No ring while moving the reference or panning.
  const showCursor = !p.moveRef && !p.panMode && !panning;
  const onPaperMove = (e: React.PointerEvent) => {
    if (pan.current) return onPanMove(e);
    const c = cursorRef.current;
    if (!c) return;
    const l = toLocal(e.clientX, e.clientY);
    c.style.transform = `translate(${l.x}px, ${l.y}px)`;
    c.style.display = '';
  };
  const onPaperLeave = () => {
    if (cursorRef.current) cursorRef.current.style.display = 'none';
  };

  const startDot = useMemo(() => {
    if (!p.guides.active) return null;
    const sub = parsePath(p.guides.active);
    return sub.map((segs) => segs[0]?.a).filter(Boolean) as { x: number; y: number }[];
  }, [p.guides.active]);

  const guideStroke = Math.max(2.5 / z, 2.2 / kz);
  const cursor = p.moveRef ? 'grab' : panning ? 'grabbing' : p.panMode ? 'grab' : showCursor && ring.eraser ? 'none' : 'crosshair';
  const viewTransform = `translate(${-p.view.ox * kz}px, ${-p.view.oy * kz}px) scale(${z})`;
  const setZoom = (factor: number) => p.onView(zoomAround(p.view, factor));

  // Perspective ruler: drag a vanishing point's handle to move it.
  const vpDrag = useRef<{ id: number; i: number } | null>(null);
  const onVpDown = (i: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* capture is best effort */
    }
    vpDrag.current = { id: e.pointerId, i };
  };
  const onVpMove = (e: React.PointerEvent) => {
    const d = vpDrag.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const q = toDoc(e.clientX, e.clientY);
    const vps = persp.vps.map((v, j) => (j === d.i ? { x: Math.round(Math.max(0, Math.min(DOC_W, q.x))), y: Math.round(Math.max(0, Math.min(DOC_H, q.y))) } : v));
    p.onVanishingPoints(vps);
  };
  const onVpUp = (e: React.PointerEvent) => {
    if (vpDrag.current?.id === e.pointerId) vpDrag.current = null;
  };
  const perspLines = useMemo(() => {
    if (!persp.on || !persp.showGrid) return '';
    let d = '';
    const R = 4000;
    for (const v of perspVps) {
      for (let a = 0; a < 360; a += 7.5) {
        const r = (a * Math.PI) / 180;
        d += `M${v.x} ${v.y}L${(v.x + Math.cos(r) * R).toFixed(1)} ${(v.y + Math.sin(r) * R).toFixed(1)}`;
      }
    }
    return d;
  }, [persp.on, persp.showGrid, perspVps]);
  const horizon = persp.count === 1 ? `M0 ${perspVps[0].y}H${DOC_W}` : (() => {
    const [a, b] = perspVps;
    const dx = b.x - a.x || 1e-6;
    const m = (b.y - a.y) / dx;
    return `M0 ${a.y - m * a.x}L${DOC_W} ${a.y + m * (DOC_W - a.x)}`;
  })();

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden bg-chrome">
      {p.topOverlay}
      <div className="flex items-center justify-center gap-3" style={{ width: '100%', height: '100%' }}>
        {splitActive && p.activeRef && (
          <div className="relative overflow-hidden rounded-md bg-[#101014] ring-1 ring-edge" style={{ width: paper.w, height: paper.h, opacity: p.refVisible ? 1 : 0.06 }}>
            <RefContent r={p.activeRef} view={{ ...p.refView, opacity: 1, flip: p.refView.flip !== p.flipped }} sheetLayers={p.sheetLayers} k={k} inPane />
            {
              // Drawn only while the grid is on, to compare proportions with the canvas; the pane is never zoomed, so scale is k.
              p.grid && <GridOverlay kz={k} patternId="lg-grid-ref" />
            }
            {/* zIndex 2 keeps the label above the grid. */}
            <div className="absolute left-2 top-2 chip bg-black/50" style={{ zIndex: 2 }}>Reference</div>
          </div>
        )}
        <div
          ref={paperRef}
          className="lg-paper relative rounded-md overflow-hidden"
          style={{ width: paper.w, height: paper.h, cursor, transform: paperTransform }}
          onWheel={onWheel}
          onPointerDownCapture={onPaperDownCapture}
          onPointerMove={onPaperMove}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onPointerLeave={onPaperLeave}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Everything drawn in document space shares the canvas zoom. */}
          <div className="absolute inset-0 pointer-events-none" style={{ transform: viewTransform, transformOrigin: '0 0' }}>
            {/* Reference / guide layer (locked: never receives ink) */}
            {p.activeRef && !splitActive && p.refVisible && (
              <div className="absolute inset-0" style={{ opacity: p.refView.opacity, zIndex: 1 }}>
                <RefContent r={p.activeRef} view={p.refView} sheetLayers={p.sheetLayers} k={k} />
              </div>
            )}
            {
              // Proportion grid on the canvas paper, with its own pattern ID; kz includes the zoom so line widths stay constant on screen.
              p.grid && <GridOverlay kz={kz} patternId="lg-grid-paper" />
            }
            {!p.guidesHidden && (p.guides.active || p.guides.done.length > 0 || p.guides.ghost) && (
              <svg className="absolute inset-0 pointer-events-none" style={{ zIndex: 6 }} width="100%" height="100%" viewBox={`0 0 ${DOC_W} ${DOC_H}`} preserveAspectRatio="none">
                {p.guides.ghost && <path d={p.guides.ghost} fill="none" stroke="rgba(228,228,231,0.08)" strokeWidth={guideStroke} strokeLinecap="round" strokeLinejoin="round" />}
                {p.guides.done.map((d, i) => (
                  <path key={i} d={d} fill="none" stroke="rgba(161,161,170,0.28)" strokeWidth={guideStroke} strokeLinecap="round" strokeLinejoin="round" />
                ))}
                {p.guides.active && (
                  <>
                    <path d={p.guides.active} fill="none" stroke="rgba(34,211,238,0.12)" strokeWidth={guideStroke * 5} strokeLinecap="round" strokeLinejoin="round" />
                    <path className="guide-active" d={p.guides.active} fill="none" stroke="#22d3ee" strokeWidth={guideStroke * 1.2} strokeLinecap="round" strokeLinejoin="round" />
                    {startDot?.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={guideStroke * 2.4} fill="#22d3ee" opacity={0.85} />)}
                  </>
                )}
                {
                  // Keyed by click time, so a second click restarts from an empty line.
                  p.demoStart !== null && p.guides.active && <GuideDemo key={p.demoStart} d={p.guides.active} start={p.demoStart} width={guideStroke * 2} onDone={p.onDemoDone} />
                }
                {
                  // Missed stretches, one amber line each, on top of the guide. This SVG handles zoom, hiding (G, V) and ignoring the pointer; exports read only the engine.
                  p.missed?.map((run, i) => (
                    <polyline key={i} points={run.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="#f59e0b" strokeWidth={guideStroke * 1.6} strokeLinecap="round" strokeLinejoin="round" />
                  ))
                }
              </svg>
            )}
            {persp.on && (
              <svg className="absolute inset-0" style={{ zIndex: 7, pointerEvents: 'none', overflow: 'visible' }} width="100%" height="100%" viewBox={`0 0 ${DOC_W} ${DOC_H}`} preserveAspectRatio="none">
                {perspLines && <path d={perspLines} stroke="rgba(245,158,11,0.13)" strokeWidth={1 / kz} fill="none" />}
                <path d={horizon} stroke="rgba(245,158,11,0.45)" strokeWidth={1.4 / kz} strokeDasharray={`${8 / kz} ${6 / kz}`} fill="none" />
                {perspVps.map((v, i) => (
                  <g key={i} data-lg-nodraw="" style={{ pointerEvents: 'auto', cursor: 'move' }} onPointerDown={onVpDown(i)} onPointerMove={onVpMove} onPointerUp={onVpUp} onPointerCancel={onVpUp}>
                    <circle cx={v.x} cy={v.y} r={16 / kz} fill="transparent" />
                    <circle cx={v.x} cy={v.y} r={8 / kz} fill="rgba(0,0,0,0.55)" stroke={VP_COLORS[i]} strokeWidth={2 / kz} />
                    <circle cx={v.x} cy={v.y} r={2 / kz} fill={VP_COLORS[i]} />
                    <text
                      x={v.x + ((flipped ? -11 : 11) / kz)}
                      y={v.y - 9 / kz}
                      fontSize={12 / kz}
                      fill={VP_COLORS[i]}
                      style={{ userSelect: 'none' }}
                      transform={flipped ? `translate(${2 * (v.x - 11 / kz)} 0) scale(-1 1)` : undefined}
                    >
                      {i + 1}
                    </text>
                  </g>
                ))}
              </svg>
            )}
          </div>
          {showCursor && (
            <div ref={cursorRef} className="lg-eraser-cursor pointer-events-none absolute left-0 top-0" style={{ zIndex: 9, display: 'none' }}>
              <div
                style={{
                  position: 'absolute',
                  // The ring takes the computed brush diameter and is centred on the pen position by shifting it back half that size.
                  width: ring.diameter,
                  height: ring.diameter,
                  left: -ring.diameter / 2,
                  top: -ring.diameter / 2,
                  borderRadius: '50%',
                  // Ink-coloured edge shows the pen colour; the contrasting shadow on both sides keeps it visible on similar backgrounds.
                  border: `1.5px solid ${ring.color}`,
                  boxShadow: `0 0 0 1px ${ring.outline}, inset 0 0 0 1px ${ring.outline}`,
                  // Visibility, not unmounting, so the ring keeps tracking and reappears in place.
                  visibility: ring.hidden ? 'hidden' : 'visible',
                }}
              />
              {
                // The centre dot belongs to the eraser; on a small pen ring it would fill the hole.
                ring.eraser && <div style={{ position: 'absolute', width: 3, height: 3, left: -1.5, top: -1.5, borderRadius: '50%', background: ring.color }} />
              }
            </div>
          )}
          {p.moveRef && (
            <div className="absolute inset-0" style={{ zIndex: 10, cursor: drag.current ? 'grabbing' : 'grab' }} onPointerDown={onMoveDown} onPointerMove={onMoveMove} onPointerUp={onMoveUp} onPointerCancel={onMoveUp}>
              <div className="absolute left-2 top-2 chip bg-black/60 text-cyan">Moving reference: drag to pan, scroll to zoom</div>
            </div>
          )}
          {p.panMode && !p.moveRef && <div className="absolute left-2 top-2 chip bg-black/60 text-cyan" style={{ zIndex: 10 }}>Panning: drag to move around the page</div>}
        </div>
      </div>
      {/* View controls sit top-right, or bottom-right when a timer bar is using the top. */}
      <div className={'absolute right-3 flex items-center gap-1 rounded-lg bg-black/55 p-1 ring-1 ring-edge ' + (p.topOverlay ? 'bottom-3' : 'top-3')} style={{ zIndex: 20 }}>
        <button className="btn px-2" title="Zoom out (-)" aria-label="Zoom out" onClick={() => setZoom(1 / 1.25)} disabled={z <= MIN_ZOOM}>
          −
        </button>
        <span className="w-12 text-center text-xs tabular-nums text-zinc-300" title="Canvas zoom">
          {Math.round(z * 100)}%
        </span>
        <button className="btn px-2" title="Zoom in (+)" aria-label="Zoom in" onClick={() => setZoom(1.25)} disabled={z >= MAX_ZOOM}>
          +
        </button>
        <button className="btn px-2 text-xs" title="Fit the page (0)" onClick={() => p.onView(FIT_VIEW)} disabled={z === 1}>
          Fit
        </button>
        <span className="mx-0.5 h-4 w-px bg-edge" />
        <button className="btn px-2" title="Rotate left 15° (Shift+R)" aria-label="Rotate left" onClick={() => p.onRotation(normAngle(rot - 15))}>
          <Icon name="rotL" size={16} />
        </button>
        <button className="btn w-12 justify-center px-1 text-xs tabular-nums" title="Canvas rotation, click to straighten" onClick={() => p.onRotation(0)} disabled={rot === 0}>
          {Math.round(rot)}°
        </button>
        <button className="btn px-2" title="Rotate right 15° (R)" aria-label="Rotate right" onClick={() => p.onRotation(normAngle(rot + 15))}>
          <Icon name="rotR" size={16} />
        </button>
        <span className="mx-0.5 h-4 w-px bg-edge" />
        <button
          className={`btn px-2 ${flipped ? 'btn-on' : ''}`}
          title={flipped ? 'Canvas is mirrored, click to unflip (F)' : 'Flip the canvas view (F)'}
          aria-label="Flip canvas"
          aria-pressed={flipped}
          onClick={p.onFlip}
        >
          <Icon name="flip" size={16} />
        </button>
      </div>
      {p.bottomOverlay}
    </div>
  );
}
