// Size, colour, visibility and stroke ownership of the pen-position ring. Pure view logic for Stage.
import type { BrushState } from '../engine/DrawingEngine';
import { widthFor } from '../engine/brushes';
import { TOOL_INFO } from '../engine/types';
// Outline colours of the ring: the light one contrasts with dark ink, the dark one with light ink.
const LIGHT = 'rgba(228,228,231,0.9)';
const DARK = 'rgba(0,0,0,0.6)';
/** `kz` is paper px per document unit (zoom included); `rotScale` is the CSS shrink of a rotated paper. */
export function brushRing(brush: Pick<BrushState, 'tool' | 'size' | 'color' | 'pressureWidth'>, kz: number, rotScale: number, stroking: boolean) {
  // The erasers keep their original size and look, also while erasing.
  if (TOOL_INFO[brush.tool].eraser) return { eraser: true, diameter: Math.max(4, brush.size * kz), color: LIGHT, outline: DARK, hidden: false };
  // Perceived brightness of the `#rrggbb` ink: light inks get a dark outline, dark inks a light one.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(brush.color.slice(i, i + 2), 16));
  const outline = 0.299 * r + 0.587 * g + 0.114 * b > 127 ? DARK : LIGHT;
  // Full-pressure width without tilt. The 6 px floor is in screen px, so undo the rotated paper's shrink.
  const diameter = Math.max(6 / rotScale, widthFor(brush, 1, 0) * kz);
  // While drawing, the ring would cover the new line, so it hides.
  return { eraser: false, diameter, color: brush.color, outline, hidden: stroking };
}
/** Owner after a press: a pen or mouse takes over (dropping a stale id); touch, such as a palm, never displaces one. */
export function strokeOwner(owner: number | null, e: { pointerId: number; pointerType: string; button: number }) {
  // DrawingEngine's button rule: a mouse draws with button 0 only, a pen or finger with any button but 1 and 2.
  if (e.pointerType === 'mouse' ? e.button !== 0 : e.button === 1 || e.button === 2) return owner;
  return e.pointerType === 'touch' && owner !== null ? owner : e.pointerId;
}
// Owner after a lift or cancel: only the owning pointer's clears it, so a palm lifting mid-stroke changes nothing.
export const strokeRelease = (owner: number | null, pointerId: number) => (owner === pointerId ? null : owner);
