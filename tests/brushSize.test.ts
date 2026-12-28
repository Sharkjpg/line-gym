/**
 * Purpose: regression test for the brush size readout in the toolbar.
 * Responsibility: render Toolbar to static markup (no DOM) and check the number beside the size slider.
 */
import { createElement, ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Toolbar } from '../src/ui/Toolbar';

// Returns the text of the readout that directly follows the size slider.
const readout = (size: number) => {
  // Static rendering runs no handlers, so only the props read during render are needed.
  const props = { tool: 'liner', size, opacity: 1 } as unknown as ComponentProps<typeof Toolbar>;
  const html = renderToStaticMarkup(createElement(Toolbar, props));
  return html.match(/class="w-20"[^>]*\/><span[^>]*>([^<]*)<\/span>/)?.[1];
};

// The slider moves in half steps, so the readout has to tell 2, 2.5 and 3 apart.
describe('toolbar brush size', () => {
  // Whole sizes must carry no trailing decimal, and the half step must not round up.
  it.each([[2, '2'], [2.5, '2.5'], [3, '3']])('shows size %s as %s', (size, text) => {
    expect(readout(size)).toBe(text);
  });
});
