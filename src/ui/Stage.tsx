import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DrawingEngine, BrushState, EngineEvents } from '../engine/DrawingEngine';
import { DOC_H, DOC_W, TOOL_INFO } from '../engine/types';
import { parsePath } from '../scoring/path';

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

/** Zoom by `factor` keeping the document point under (fx, fy) — fractions of the paper — fixed. */
export function zoomAround(v: CanvasView, factor: number, fx = 0.5, fy = 0.5): CanvasView {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom * factor));
  const dx = v.ox + (fx * DOC_W) / v.zoom;
  const dy = v.oy + (fy * DOC_H) / v.zoom;
  return clampView({ zoom, ox: dx - (fx * DOC_W) / zoom, oy: dy - (fy * DOC_H) / zoom });
}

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
  guidesHidden: boolean;
  moveRef: boolean;
  /** Space held with no reference loaded: drag pans the zoomed canvas. */
  panMode: boolean;
  view: CanvasView;
  onView: (v: CanvasView) => void;
  layerVisible: { construction: boolean; ink: boolean };
  constructionOpacity: number;
  topOverlay?: React.ReactNode;
  bottomOverlay?: React.ReactNode;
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

export function Stage(p: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DrawingEngine | null>(null);
  const [box, setBox] = useState({ w: 800, h: 500 });
  const [paper, setPaper] = useState({ w: 800, h: 500 });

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

  // Reference pan / zoom while in move mode.
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const onMoveDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: p.refView.x, vy: p.refView.y };
  };
  const onMoveMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    p.onRefView({ ...p.refView, x: d.vx + (e.clientX - d.x) / kz, y: d.vy + (e.clientY - d.y) / kz });
  };
  const onMoveUp = () => (drag.current = null);

  // Canvas pan: Space-drag (no reference), middle / right button or a pen's barrel button.
  const pan = useRef<{ id: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const startPan = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: p.view.ox, oy: p.view.oy };
    setPanning(true);
  };
  const onPaperDownCapture = (e: React.PointerEvent) => {
    if (p.moveRef) return;
    const panButton = e.button === 1 || e.button === 2;
    if (!panButton && !p.panMode) return;
    e.preventDefault();
    startPan(e);
  };
  const onPanMove = (e: React.PointerEvent) => {
    const d = pan.current;
    if (!d || e.pointerId !== d.id) return;
    p.onView(clampView({ zoom: p.view.zoom, ox: d.ox - (e.clientX - d.x) / kz, oy: d.oy - (e.clientY - d.y) / kz }));
  };
  const endPan = (e: React.PointerEvent) => {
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
    // Scroll to zoom around the pointer; Shift-scroll pans sideways.
    const r = paperRef.current!.getBoundingClientRect();
    if (e.shiftKey) {
      const dx = (e.deltaY || e.deltaX) / kz;
      p.onView(clampView({ ...p.view, ox: p.view.ox + dx }));
      return;
    }
    const factor = Math.pow(1.0015, -e.deltaY);
    p.onView(zoomAround(p.view, factor, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
  };

  // Eraser circle: follows the pen (hovering or drawing) at the eraser's real size.
  const cursorRef = useRef<HTMLDivElement>(null);
  const eraser = TOOL_INFO[p.brush.tool].eraser;
  const showCursor = eraser && !p.moveRef && !p.panMode && !panning;
  const cursorD = Math.max(4, p.brush.size * kz);
  const onPaperMove = (e: React.PointerEvent) => {
    if (pan.current) return onPanMove(e);
    const c = cursorRef.current;
    if (!c) return;
    const r = paperRef.current!.getBoundingClientRect();
    c.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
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
  const cursor = p.moveRef ? 'grab' : panning ? 'grabbing' : p.panMode ? 'grab' : showCursor ? 'none' : 'crosshair';
  const viewTransform = `translate(${-p.view.ox * kz}px, ${-p.view.oy * kz}px) scale(${z})`;
  const setZoom = (factor: number) => p.onView(zoomAround(p.view, factor));

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden bg-chrome">
      {p.topOverlay}
      <div className="flex items-center justify-center gap-3" style={{ width: '100%', height: '100%' }}>
        {splitActive && p.activeRef && (
          <div className="relative overflow-hidden rounded-md bg-[#101014] ring-1 ring-edge" style={{ width: paper.w, height: paper.h, opacity: p.refVisible ? 1 : 0.06 }}>
            <RefContent r={p.activeRef} view={{ ...p.refView, opacity: 1 }} sheetLayers={p.sheetLayers} k={k} inPane />
            <div className="absolute left-2 top-2 chip bg-black/50">Reference</div>
          </div>
        )}
        <div
          ref={paperRef}
          className="lg-paper relative rounded-md overflow-hidden"
          style={{ width: paper.w, height: paper.h, cursor }}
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
            {p.grid && (
              <svg className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }} width="100%" height="100%" viewBox={`0 0 ${DOC_W} ${DOC_H}`} preserveAspectRatio="none">
                <defs>
                  <pattern id="lg-grid" width="100" height="100" patternUnits="userSpaceOnUse">
                    <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(34,211,238,0.16)" strokeWidth={1 / kz} />
                  </pattern>
                </defs>
                <rect width={DOC_W} height={DOC_H} fill="url(#lg-grid)" />
                <path d={`M ${DOC_W / 2} 0 V ${DOC_H} M 0 ${DOC_H / 2} H ${DOC_W} M 0 0 L ${DOC_W} ${DOC_H} M ${DOC_W} 0 L 0 ${DOC_H}`} stroke="rgba(34,211,238,0.28)" strokeWidth={1.2 / kz} fill="none" />
                <path d={`M ${DOC_W / 3} 0 V ${DOC_H} M ${(DOC_W * 2) / 3} 0 V ${DOC_H} M 0 ${DOC_H / 3} H ${DOC_W} M 0 ${(DOC_H * 2) / 3} H ${DOC_W}`} stroke="rgba(245,158,11,0.18)" strokeWidth={1 / kz} fill="none" />
              </svg>
            )}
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
              </svg>
            )}
          </div>
          {showCursor && (
            <div ref={cursorRef} className="lg-eraser-cursor pointer-events-none absolute left-0 top-0" style={{ zIndex: 9, display: 'none' }}>
              <div
                style={{
                  position: 'absolute',
                  width: cursorD,
                  height: cursorD,
                  left: -cursorD / 2,
                  top: -cursorD / 2,
                  borderRadius: '50%',
                  border: '1.5px solid rgba(228,228,231,0.9)',
                  boxShadow: '0 0 0 1px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(0,0,0,0.6)',
                }}
              />
              <div style={{ position: 'absolute', width: 3, height: 3, left: -1.5, top: -1.5, borderRadius: '50%', background: 'rgba(228,228,231,0.9)' }} />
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
      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg bg-black/55 p-1 ring-1 ring-edge" style={{ zIndex: 20 }}>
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
      </div>
      {p.bottomOverlay}
    </div>
  );
}
