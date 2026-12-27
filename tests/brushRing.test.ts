// Checks the size, colour and visibility decisions for the pen-position ring.
import { describe, expect, it } from 'vitest';
import { TOOL_INFO, ToolId } from '../src/engine/types';
import { brushRing, strokeOwner, strokeRelease } from '../src/ui/brushRing';

// The ring for a tool with its default size and colour.
const ring = (tool: ToolId, kz = 1, rot = 1, down = false) => brushRing({ tool, pressureWidth: true, ...TOOL_INFO[tool].defaults }, kz, rot, down);
const pens: ToolId[] = ['liner', 'pencil', 'bluepen'];
describe('brushRing', () => {
  // kz carries the zoom; the floor is 6 screen px even on a shrunk, rotated paper.
  it('scales with zoom, never draws under 6 screen px and keeps the eraser size', () => {
    expect([ring('pencil').diameter, ring('pencil', 2).diameter]).toEqual([7, 14]);
    expect([ring('bluepen', 0.5).diameter, ring('bluepen', 0.5, 0.5).diameter * 0.5]).toEqual([6, 6]);
    // Eraser: size × kz with a 4 px floor as before, whatever the rotation.
    expect([ring('hardEraser', 2, 0.5).diameter, ring('softEraser', 0.05, 0.5).diameter]).toEqual([36, 4]);
  });

  // The ring takes the ink colour; only a dark ink gets the light outline.
  it('uses each drawing tool colour with a contrasting outline', () => {
    for (const t of pens) expect(ring(t).color).toBe(TOOL_INFO[t].defaults.color);
    expect(ring('liner').outline).toBe('rgba(0,0,0,0.6)');
    expect(brushRing({ tool: 'liner', size: 4, color: '#dc2626', pressureWidth: true }, 1, 1, false).outline).toBe('rgba(228,228,231,0.9)');
  });

  // Palm (1) then pen (2): the palm's lift changes nothing. Pen 4 replaces an owner whose lift was missed.
  it('hides drawing rings until the pen that owns the stroke lifts', () => {
    // Builds a button-0 press event with just the fields strokeOwner reads.
    const press = (pointerId: number, pointerType: string) => ({ pointerId, pointerType, button: 0 });
    const owner = strokeOwner(strokeOwner(null, press(1, 'touch')), press(2, 'pen'));
    expect([strokeRelease(owner, 1), strokeOwner(owner, press(3, 'touch')), strokeRelease(owner, 2), strokeOwner(owner, press(4, 'pen'))]).toEqual([2, 2, null, 4]);
    for (const t of pens) expect(ring(t, 1, 1, true).hidden).toBe(true);
    expect(ring('hardEraser', 1, 1, true).hidden).toBe(false);
  });
});
