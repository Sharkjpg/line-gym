/**
 * Purpose: frame the active lesson step's guide with one key, and go back with a second press.
 * Responsibility: pure view math and the save / restore / drop rules; App applies the result.
 */
import { DOC_H, DOC_W } from '../engine/types';
import { sampleSvgPathDom } from '../scoring/path';
import { CanvasView, clampView, MAX_ZOOM } from '../ui/Stage';

/** Share of the view the guide fills, leaving 15% margin on each side. */
const FILL = 0.7;
export type Box = { x: number; y: number; w: number; h: number };
/** The view to go back to, plus the framed view and step that keep it valid. */
export type StepZoom = { back: CanvasView; framed: CanvasView; step: object };

/** Bounding box of the guide's sampled points; null when there are none. */
export function guideBox(d: string): Box | null {
  const pts = sampleSvgPathDom(d, 6).flat();
  if (!pts.length) return null;
  const [xs, ys] = [pts.map((p) => p.x), pts.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Zoom and pan that center the box. Rotation and flip need no input: Stage shrinks the whole paper to fit (rotationFit). */
export function frameView(b: Box): CanvasView {
  // A zero width or height divides to Infinity, so the other side or MAX_ZOOM decides.
  const zoom = Math.min(MAX_ZOOM, (DOC_W * FILL) / b.w, (DOC_H * FILL) / b.h);
  // clampView stops at the fitted view and at the page edges, where the box sits off center.
  return clampView({ zoom, ox: b.x + b.w / 2 - DOC_W / zoom / 2, oy: b.y + b.h / 2 - DOC_H / zoom / 2 });
}

/** Keep the saved view only on the same step with the framed view untouched: any hand zoom or pan makes a new view object. */
export function keptStepZoom(saved: StepZoom | null, view: CanvasView, step: object | undefined): StepZoom | null {
  return saved && saved.framed === view && saved.step === step ? saved : null;
}

/** What one press can frame: a lesson step's guide, or the drawing itself (one stable object, so restore works). */
export type ZoomTarget = { path: string } | { bounds: () => Box | null };

/** One key press: restore a still valid saved view, otherwise frame the target and remember this view. */
export function pressStepZoom(saved: StepZoom | null, view: CanvasView, step: ZoomTarget): { view: CanvasView; saved: StepZoom | null } {
  const kept = keptStepZoom(saved, view, step);
  if (kept) return { view: kept.back, saved: null };
  // The drawing is measured at press time, so it includes the latest strokes.
  const box = 'path' in step ? guideBox(step.path) : step.bounds();
  // An empty guide or page has nothing to frame, so the view stays and nothing is saved.
  if (!box) return { view, saved: null };
  const framed = frameView(box);
  return { view: framed, saved: { back: view, framed, step } };
}
