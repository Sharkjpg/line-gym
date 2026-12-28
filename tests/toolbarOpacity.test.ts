// Check the rendered brush opacity slider against its visible readout.
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Toolbar } from '../src/ui/Toolbar';

// Cover both endpoints and an intermediate brush setting.
it.each([[0.05, '5%'], [0.35, '35%'], [1, '100%']] as const)('announces opacity %s as %s', (opacity, text) => {
  // Isolate the input and readout under the same opacity label.
  const props = { tool: 'liner', layer: 'ink', size: 4, opacity } as ComponentProps<typeof Toolbar>;
  const html = renderToStaticMarkup(createElement(Toolbar, props));
  const label = html.match(/>Opacity<\/span>(<input[^>]*>)<span[^>]*>([^<]*)<\/span>/);
  const slider = label?.[1];

  // Keep numeric range semantics separate from the spoken percentage.
  expect(slider).toContain('type="range"');
  expect(slider).toContain('min="0.05"');
  expect(slider).toContain('max="1"');
  expect(slider).toContain('step="0.05"');
  expect(slider).toContain(`value="${opacity}"`);
  expect(slider).toContain('aria-label="Brush opacity"');
  expect(slider).toContain(`aria-valuetext="${text}"`);
  expect(label?.[2]).toBe(text);
});
