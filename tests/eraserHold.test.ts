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
});
it('borrows the soft or last eraser and restores after a hold', () => {
  expect(createEraserHold().press('liner', null, 0)).toEqual({ tool: 'softEraser', pick: false });
  expect(createEraserHold().press('liner', 'hardEraser', 0)).toEqual({ tool: 'hardEraser', pick: false });
  expect(pressed().release(250)).toEqual(back);
});
it('treats a short press with a stroke as temporary', () => {
  const h = pressed();
  h.stroke();
  h.strokeEnd();
  expect(h.release(100)).toEqual(back);
});
it('ignores a repeated press', () => {
  const h = pressed();
  expect(h.press('softEraser', null, 240)).toBeNull();
  expect(h.release(260)).toEqual(back);
});
it('restores on blur and ignores the late keyup', () => {
  const h = pressed();
  expect(h.cancel()).toEqual(back);
  expect(h.release(500)).toBeNull();
});
it('waits for the stroke to end when released mid-stroke', () => {
  const h = pressed();
  h.stroke();
  expect(h.release(100)).toBeNull();
  expect(h.strokeEnd()).toEqual(back);
});
it('keeps a tool chosen during the hold', () => {
  const h = pressed();
  h.override();
  expect(h.release(500)).toBeNull();
});
