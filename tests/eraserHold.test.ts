// Cover the E key decisions without a DOM: taps, holds, strokes and interruptions.
import { expect, it } from 'vitest';
import { createEraserHold } from '../src/modes/eraserHold';
// Start a fresh tracker with E pressed at time 0.
function pressed(tool: 'liner' | 'hardEraser' = 'liner') {
  const h = createEraserHold();
  h.press(tool, null, 0);
  return h;
}
const back = { tool: 'liner', pick: false };
it('keeps the tap action and the eraser flip', () => {
  expect(pressed().release(100)).toEqual({ tool: 'hardEraser', pick: true });
  expect(pressed('hardEraser').release(100)).toEqual({ tool: 'softEraser', pick: true });
  // A hold from a brush borrows Soft and gives the brush back.
  expect(createEraserHold().press('liner', null, 0)).toEqual({ tool: 'softEraser', pick: false });
  expect(pressed().release(250)).toEqual(back);
});
it('treats a short press with a stroke as temporary, waiting for pen up', () => {
  const h = pressed();
  h.stroke();
  expect(h.release(100)).toBeNull();
  expect(h.strokeEnd()).toEqual(back);
});
it('restores after a cancelled stroke without needing another one', () => {
  const h = pressed();
  // Draw with E held so the later release counts as a hold, not a tap.
  h.stroke();
  h.strokeEnd(); // The app sends a cancelled stroke here too.
  expect(h.release(100)).toEqual(back);
});
it('ignores a repeat, restores on blur, and keeps a tool chosen during the hold', () => {
  const h = pressed();
  expect(h.press('softEraser', null, 240)).toBeNull();
  expect(h.cancel()).toEqual(back);
  h.press('liner', null, 0);
  h.override();
  expect(h.release(500)).toBeNull();
});
