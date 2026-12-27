// Cover the E key decisions without a DOM: taps, holds, strokes and interruptions.
import { expect, it } from 'vitest';
import { createEraserHold } from '../src/modes/eraserHold';

// Expected results: a temporary switch, or a lasting pick.
const temp = (tool: string) => ({ tool, pick: false });
const pick = (tool: string) => ({ tool, pick: true });

// Start a fresh tracker with E pressed at time 0 while the liner is active.
function pressed() {
  const h = createEraserHold();
  expect(h.press('liner', null, 0)).toEqual(temp('softEraser'));
  return h;
}

it('keeps the tap action, including the flip between erasers', () => {
  expect(pressed().release(100)).toEqual(pick('hardEraser'));
  const h = createEraserHold();
  expect(h.press('hardEraser', 'hardEraser', 0)).toBeNull();
  expect(h.release(100)).toEqual(pick('softEraser'));
});

it('restores after a hold, using the last picked eraser', () => {
  expect(pressed().release(250)).toEqual(temp('liner'));
  expect(createEraserHold().press('pencil', 'hardEraser', 0)).toEqual(temp('hardEraser'));
});

it('treats a short press with a stroke as temporary', () => {
  const h = pressed();
  h.stroke();
  h.strokeEnd();
  expect(h.release(100)).toEqual(temp('liner'));
});

it('ignores a repeated press', () => {
  const h = pressed();
  // The repeat must neither restart the timer nor forget the liner.
  expect(h.press('softEraser', null, 240)).toBeNull();
  expect(h.release(260)).toEqual(temp('liner'));
});

it('restores on blur and ignores the late keyup', () => {
  const h = pressed();
  expect(h.cancel()).toEqual(temp('liner'));
  expect(h.release(500)).toBeNull();
});

it('waits for the stroke to end when released mid-stroke', () => {
  const h = pressed();
  h.stroke();
  expect(h.release(100)).toBeNull();
  expect(h.strokeEnd()).toEqual(temp('liner'));
});

it('keeps a tool chosen during the hold', () => {
  const h = pressed();
  h.override();
  expect(h.release(500)).toBeNull();
});
