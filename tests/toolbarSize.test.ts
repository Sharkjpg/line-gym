// Check the rendered brush size slider against its visible readout.
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { MAX_SIZE, MIN_SIZE } from '../src/engine/types';
import { Toolbar } from '../src/ui/Toolbar';

// Cover both size limits and a half step, which must not be rounded.
it.each([[MIN_SIZE, '1'], [2.5, '2.5'], [MAX_SIZE, '120']] as const)('announces brush size %s as %s', (size, text) => {
  // Isolate the input and readout under the same size label.
  const props = { tool: 'liner', layer: 'ink', size, opacity: 1 } as ComponentProps<typeof Toolbar>;
  const html = renderToStaticMarkup(createElement(Toolbar, props));
  const label = html.match(/>Size<\/span>(<input[^>]*>)<span[^>]*>([^<]*)<\/span>/);
  const slider = label?.[1];

  // Keep the numeric range while giving it a fixed name and a spoken value.
  expect(slider).toContain('type="range"');
  expect(slider).toContain(`min="${MIN_SIZE}"`);
  expect(slider).toContain(`max="${MAX_SIZE}"`);
  expect(slider).toContain('step="0.5"');
  expect(slider).toContain(`value="${size}"`);
  expect(slider).toContain('aria-label="Brush size"');
  expect(slider).toContain(`aria-valuetext="${text}"`);
  expect(label?.[2]).toBe(text);
});
