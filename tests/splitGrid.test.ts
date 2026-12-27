/**
 * Purpose: regression tests for the construction grid in the split reference view.
 * Responsibility: render Stage to static markup (no DOM) and check which grid patterns it emits.
 */
import { createElement, ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FIT_VIEW, Stage } from '../src/ui/Stage';

// Renders Stage with a loaded reference; only the split and grid switches vary between cases.
const render = (split: boolean, grid: boolean) => {
  // Static rendering runs no effects or handlers, so only the props read during render matter.
  const props = {
    split,
    grid,
    activeRef: { id: 'r', title: 'Ref', url: 'ref.png' },
    refView: { opacity: 1, scale: 1, x: 0, y: 0, flip: false, gray: false, contrast: false, invert: false },
    refVisible: true,
    sheetLayers: { construction: true, forms: true, contour: true },
    brush: { tool: 'liner', size: 4, color: '#e4e4e7' },
    guides: { done: [] },
    view: FIT_VIEW,
    rotation: 0,
    perspective: { on: false, showGrid: false, count: 1, vps: [{ x: 0, y: 0 }] },
  } as unknown as ComponentProps<typeof Stage>;
  return renderToStaticMarkup(createElement(Stage, props));
};

// A pattern counts only when it is both defined and used as a fill.
const hasGrid = (html: string, id: string) => html.includes(`<pattern id="${id}"`) && html.includes(`fill="url(#${id})"`);

// Covers the grid on the split reference pane and the paper, including the switches that hide it.
describe('split reference grid', () => {
  it('draws distinct grids on both panes when split and grid are on', () => {
    const html = render(true, true);
    expect(hasGrid(html, 'lg-grid-ref')).toBe(true);
    expect(hasGrid(html, 'lg-grid-paper')).toBe(true);
  });

  // With split off there is no reference pane, so only the paper pattern may appear.
  it('draws only the paper grid without split view', () => {
    const html = render(false, true);
    expect(html).not.toContain('lg-grid-ref');
    expect(hasGrid(html, 'lg-grid-paper')).toBe(true);
  });

  // The grid switch must remove both overlays even while the split pane is showing.
  it('draws no grid when the grid is off', () => {
    const html = render(true, false);
    expect(html).not.toContain('lg-grid-ref');
    expect(html).not.toContain('lg-grid-paper');
  });
});
