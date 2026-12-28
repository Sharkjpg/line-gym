// Exercise App's toolbar, lesson and temporary eraser handlers across renders.
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import * as lessons from '../src/modes/useLessonRunner';
import { Toolbar } from '../src/ui/Toolbar';

// Server rendering skips effects, so capture the keyboard binding that depends on the E hold.
const keyboard = vi.hoisted(() => vi.fn());
// Keep React's own state and refs for each successive render.
vi.mock('react', async (original) => ({
  ...await original<object>(),
  // Only install App's key listeners, leaving browser-only effects dormant.
  useEffect(effect: () => void, deps?: unknown[]) {
    // The keyboard binding shares the hold tracker with the stroke handlers.
    if (deps?.some(isHold)) keyboard.mockImplementation(effect);
  },
}));

// Recognize the eraser tracker without depending on hook order.
function isHold(value: unknown) {
  return typeof value === 'object' && value !== null && 'override' in value;
}

// Restore the lesson spy and browser stub after each scenario.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Run one action per render so React applies each selection before the next input.
function run(...steps: Array<(props: ComponentProps<typeof Toolbar>, keys: EventTarget) => void>) {
  const keys = new EventTarget();
  vi.stubGlobal('window', Object.assign(keys, { innerWidth: 1200 }));
  let index = 0;

  // Inspect App's actual toolbar props without mounting the drawing canvas.
  function Scenario() {
    const tree = App();
    // Find the toolbar independently of its position among the root children.
    const toolbar = tree.props.children.find((child: { type?: unknown } | null) => child?.type === Toolbar);
    // Attach the listeners once, as keyRef tracks subsequent renders.
    if (!index) keyboard();
    steps[index++]?.(toolbar.props, keys);
    return null;
  }
  renderToStaticMarkup(createElement(Scenario));
  expect(index).toBe(steps.length);
}

// A second click on the liner must leave it on construction.
it('keeps the manually selected layer for the active brush', () => {
  run(
    // Move the liner off its default layer.
    (p) => p.onLayer('construction'),
    // Reselect the active brush.
    (p) => p.onTool(p.tool),
    // Check the resulting toolbar state.
    (p) => expect(p).toMatchObject({ tool: 'liner', layer: 'construction' }),
  );
});

// Changing brushes still follows each tool's default.
it('switches layers when switching brushes', () => {
  run(
    // Start with the liner on ink.
    (p) => p.onTool('pencil'),
    // The pencil belongs on construction.
    (p) => expect(p).toMatchObject({ tool: 'pencil', layer: 'construction' }),
  );
});

// A named lesson tool must reset the layer even when already selected.
it('honors the lesson layer for a repeated tool', () => {
  const runner = vi.spyOn(lessons, 'useLessonRunner');
  run(
    // Move away from ink before the lesson step.
    (p) => p.onLayer('construction'),
    // Ask for the liner through the real lesson callback.
    () => runner.mock.lastCall![0].onStepTool!('liner'),
    // The step requires ink.
    (p) => expect(p.layer).toBe('ink'),
  );
});

// Borrowing an eraser must preserve the layer on both press and release.
it('restores the brush on its manual layer after holding E', () => {
  run(
    // Choose a nondefault layer.
    (p) => p.onLayer('construction'),
    // Hold E long enough to avoid a tap.
    (_, keys) => keys.dispatchEvent(Object.assign(new Event('keydown'), { key: 'e' })),
    // Verify the borrowed eraser before releasing it.
    (p, keys) => {
      expect(p).toMatchObject({ tool: 'softEraser', layer: 'construction' });
      keys.dispatchEvent(Object.defineProperty(Object.assign(new Event('keyup'), { key: 'e' }), 'timeStamp', { value: Infinity }));
    },
    // The restored liner should still draw on construction.
    (p) => expect(p).toMatchObject({ tool: 'liner', layer: 'construction' }),
  );
});
