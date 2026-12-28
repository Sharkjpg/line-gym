/**
 * Purpose: accessibility tests for the toolbar's stage and view toggles.
 * Responsibility: render Toolbar to static markup (no DOM) and check each toggle's name and pressed state.
 */
import { createElement, ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Toolbar } from '../src/ui/Toolbar';

// Accessible names in toolbar order.
const NAMES = [
  'Peek / hide guide',
  'Show / hide reference',
  'Move / zoom reference',
  'Reference vs. canvas side by side',
  'Construction grid',
  'Perspective ruler',
];

// Returns the pressed state of each named toggle; `on` flips all six together.
const pressed = (compact: boolean, on: boolean) => {
  // The guide button is pressed while guides are not hidden, so its flag is inverted.
  const props = {
    tool: 'liner', size: 4, opacity: 1, compact, hasGuides: true, hasRef: true,
    guidesHidden: !on, refVisible: on, moveRef: on, split: on, grid: on, ruler: on,
  } as unknown as ComponentProps<typeof Toolbar>;
  const buttons = renderToStaticMarkup(createElement(Toolbar, props)).match(/<button[^>]*>/g)!;
  // Each name must belong to exactly one button.
  return NAMES.map((name) => {
    const found = buttons.filter((b) => b.includes(`aria-label="${name}"`));
    expect(found, name).toHaveLength(1);
    return found[0].match(/aria-pressed="(true|false)"/)?.[1];
  });
};

// Both layouts must announce the same names and states.
describe('Toolbar view toggles', () => {
  // Compact mode hides visible text, so the names cannot depend on it.
  it.each([false, true])('names all six toggles and reports their state (compact=%s)', (compact) => {
    expect(pressed(compact, true)).toEqual(NAMES.map(() => 'true'));
    expect(pressed(compact, false)).toEqual(NAMES.map(() => 'false'));
  });
});
