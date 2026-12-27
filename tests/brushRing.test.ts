// Checks the size, colour and visibility decisions for the pen-position ring.
import { describe, expect, it } from 'vitest';
import { TOOL_INFO, ToolId } from '../src/engine/types';
import { brushRing } from '../src/ui/brushRing';

// The ring for a tool with its default size and colour.
const ring = (tool: ToolId, kz = 1, rot = 1, down = false) => brushRing({ tool, pressureWidth: true, ...TOOL_INFO[tool].defaults }, kz, rot, down);
const pens: ToolId[] = ['liner', 'pencil', 'bluepen'];

describe('brushRing', () => {
  // kz carries the zoom; the floor is 6 screen px even on a shrunk, rotated paper.
  it('scales with zoom and never draws under 6 screen px', () => {
    expect([ring('pencil').diameter, ring('pencil', 2).diameter]).toEqual([7, 14]);
    expect([ring('bluepen', 0.5).diameter, ring('bluepen', 0.5, 0.5).diameter * 0.5]).toEqual([6, 6]);
  });

  // The ring takes the ink colour; only a dark ink gets the light outline.
  it('uses each drawing tool colour with a contrasting outline', () => {
    for (const t of pens) expect(ring(t).color).toBe(TOOL_INFO[t].defaults.color);
    expect(ring('liner').outline).toBe('rgba(0,0,0,0.6)');
    expect(brushRing({ tool: 'liner', size: 4, color: '#dc2626', pressureWidth: true }, 1, 1, false).outline).toBe('rgba(228,228,231,0.9)');
  });

  // Same formula as before: size × kz with a 4 px floor, whatever the rotation.
  it('keeps the eraser size', () => {
    expect([ring('hardEraser', 2, 0.5).diameter, ring('softEraser', 0.05, 0.5).diameter]).toEqual([36, 4]);
  });

  // Only the drawing tools hide while the pointer is down.
  it('hides drawing rings during a stroke, not the eraser', () => {
    for (const t of pens) expect(ring(t, 1, 1, true).hidden).toBe(true);
    expect(ring('hardEraser', 1, 1, true).hidden).toBe(false);
  });
});
