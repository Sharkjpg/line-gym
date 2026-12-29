// Check which layer App selects when an artist returns from an eraser to a brush.
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import type { LayerId, ToolId } from '../src/engine/types';
import * as lessons from '../src/modes/useLessonRunner';
import { Toolbar } from '../src/ui/Toolbar';

// Server rendering skips effects, and these toolbar scenarios need none of them.
vi.mock('react', async (original) => ({ ...await original<object>(), useEffect() {} }));

// Restore the lesson spy and browser stub after each scenario.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Step = (props: ComponentProps<typeof Toolbar>) => void;

// Click a tool in the toolbar.
const pick = (t: ToolId): Step => (p) => p.onTool(t);
// Click a layer in the toolbar.
const choose = (l: LayerId): Step => (p) => p.onLayer(l);
// Assert the active tool and layer.
const shows = (tool: ToolId, layer: LayerId): Step => (p) => expect(p).toMatchObject({ tool, layer });

// Run one action per render so React applies each selection before the next input.
function run(...steps: Step[]) {
  vi.stubGlobal('window', { innerWidth: 1200 });
  let index = 0;
  // Inspect App's actual toolbar props without mounting the drawing canvas.
  function Scenario() {
    // Find the toolbar independently of its position among the root children.
    const toolbar = App().props.children.find((child: { type?: unknown } | null) => child?.type === Toolbar);
    steps[index++]?.(toolbar.props);
    return null;
  }
  renderToStaticMarkup(createElement(Scenario));
  expect(index).toBe(steps.length);
}

// The reported bug: the pencil was moved to ink by hand, then erased with.
it('returns the same brush to its hand-picked layer', () => {
  run(pick('pencil'), choose('ink'), pick('softEraser'), pick('pencil'), shows('pencil', 'ink'));
});

// A layer picked for erasing does not replace the layer the brush drew on.
it('ignores layer changes made while erasing', () => {
  run(pick('pencil'), choose('ink'), pick('softEraser'), choose('construction'), pick('hardEraser'), pick('pencil'), shows('pencil', 'ink'));
});

// Only the brush used before the eraser resumes its layer.
it('applies the default layer of a different brush', () => {
  run(pick('pencil'), pick('softEraser'), pick('liner'), shows('liner', 'ink'));
});

// Lesson steps ask for the default layer explicitly.
it('lets a lesson step override the remembered layer', () => {
  const runner = vi.spyOn(lessons, 'useLessonRunner');
  // Request the liner through the real lesson callback while erasing.
  const lessonLiner = () => runner.mock.lastCall![0].onStepTool!('liner');
  run(choose('construction'), pick('softEraser'), lessonLiner, shows('liner', 'ink'));
});
