// Sight-measuring overlay: drag lines over the drawing area to compare angles and lengths.
// Lines live only in this component's state, so unmounting forgets them and they never reach the ink.
import { useState, type PointerEvent } from 'react';

// Screen px from the overlay's top-left corner.
type Point = { x: number; y: number };
type Line = { start: Point; end: Point };
const MIN_DRAG = 4; // Screen px; a shorter drag is a tap and must not become the unit.
// End-to-end distance, for ratios and the minimum drag.
const length = (l: Line) => Math.hypot(l.end.x - l.start.x, l.end.y - l.start.y);

/** Tilt from horizontal (0 to 90°) and length relative to the unit; the ratio is 1 without a usable unit. */
export function measure(start: Point, end: Point, unitLength?: number) {
  // Absolute deltas make all four drag directions read the same tilt.
  const angle = Math.round((Math.atan2(Math.abs(end.y - start.y), Math.abs(end.x - start.x)) * 180) / Math.PI);
  const ratio = unitLength ? Math.round((length({ start, end }) / unitLength) * 100) / 100 : 1;
  return { angle, ratio };
}

// Collects a unit and a comparison drag, and draws both with readouts.
export function MeasureOverlay() {
  const [unit, setUnit] = useState<Line | null>(null); // First drag of this hold.
  const [latest, setLatest] = useState<Line | null>(null); // Most recent later drag.
  const [drag, setDrag] = useState<(Line & { id: number }) | null>(null); // Drag in progress.
  // Screen px relative to the overlay, so zoom, rotation and flip need no conversion.
  const at = (e: PointerEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  // Starts a drag, only for the primary button or pen contact; a palm touch cannot replace an active one.
  const down = (e: PointerEvent) => {
    e.preventDefault();
    if (e.button !== 0 || (drag && e.pointerType === 'touch')) return;
    // Capture keeps the drag alive when it leaves the drawing area.
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: e.pointerId, start: at(e), end: at(e) });
  };
  // Stretches the active drag, only for the pointer that started it.
  const move = (e: PointerEvent) => { if (drag?.id === e.pointerId) setDrag({ ...drag, end: at(e) }); };
  // Finishes and stores the drag; releasing any other pointer must not end it.
  const up = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    const line = { start: drag.start, end: at(e) };
    setDrag(null);
    // A tap is dropped, so it never becomes the unit.
    if (length(line) < MIN_DRAG) return;
    // The first real drag becomes the unit; each later one replaces the previous.
    (unit ? setLatest : setUnit)(line);
  };
  // A drag long enough to count previews in place of the line it will set or replace.
  const live = drag && length(drag) >= MIN_DRAG ? drag : null;
  const shown = [unit ?? live, unit ? (live ?? latest) : null];
  return (
    // z-index 30 sits above the stage controls, so nothing underneath receives the pointer.
    <svg className="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none" style={{ zIndex: 30 }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onContextMenu={(e) => e.preventDefault()}>
      {shown.map((l, i) => {
        if (!l) return null;
        // Slot 0 is the unit (dim grey); slot 1 is the comparison (cyan).
        const color = i ? '#22d3ee' : '#a1a1aa';
        const m = measure(l.start, l.end, i && unit ? length(unit) : undefined);
        return (
          <g key={i} fill={color}>
            <line x1={l.start.x} y1={l.start.y} x2={l.end.x} y2={l.end.y} stroke={color} strokeWidth={1} />
            {/* The dark outline painted under the text keeps it readable over ink and references. */}
            <text x={(l.start.x + l.end.x) / 2} y={(l.start.y + l.end.y) / 2 - 6} textAnchor="middle" fontSize={12} stroke="#000" strokeWidth={3} paintOrder="stroke">
              {`${m.angle}° · ${m.ratio.toFixed(2)}×`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
