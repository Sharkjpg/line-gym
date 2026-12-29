/**
 * Purpose: accessibility tests for the toolbar's icon-only action buttons.
 * Responsibility: render Toolbar to static markup (no DOM) and check each action's name and disabled state.
 */
import { createElement, ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Toolbar } from '../src/ui/Toolbar';

// Accessible names in toolbar order.
const NAMES = ['Undo', 'Redo', 'Clear active layer', 'Timelapse replay', 'Save to sketchbook', 'Export PNG'];

// Returns the names of the disabled actions, after checking that each name belongs to exactly one button.
const disabled = (compact: boolean, canUndo: boolean, canRedo: boolean, canTimelapse: boolean) => {
  // Only the props that affect rendering are needed.
  const props = {
    tool: 'liner', size: 4, opacity: 1, compact, canUndo, canRedo, canTimelapse,
  } as unknown as ComponentProps<typeof Toolbar>;
  const buttons = renderToStaticMarkup(createElement(Toolbar, props)).match(/<button[^>]*>/g)!;
  // A missing or duplicated name fails here.
  return NAMES.filter((name) => {
    const found = buttons.filter((b) => b.includes(`aria-label="${name}"`));
    expect(found, name).toHaveLength(1);
    return found[0].includes(' disabled=""');
  });
};

// Both layouts must announce the same names and states.
describe('Toolbar action buttons', () => {
  // Each flag is enabled on its own, so a button wired to the wrong flag fails.
  it.each([false, true])('names all six actions and keeps their disabled state (compact=%s)', (compact) => {
    expect(disabled(compact, false, false, false)).toEqual(['Undo', 'Redo', 'Timelapse replay']);
    expect(disabled(compact, true, false, false)).toEqual(['Redo', 'Timelapse replay']);
    expect(disabled(compact, false, true, false)).toEqual(['Undo', 'Timelapse replay']);
    expect(disabled(compact, false, false, true)).toEqual(['Undo', 'Redo']);
  });
});
