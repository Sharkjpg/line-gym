/**
 * Purpose: regression tests for Space-drag panning in the split reference view.
 * Responsibility: check the move-reference / pan decision and the toolbar's Move reference disabled state.
 */
import { createElement, ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { stagePointerMode } from '../src/ui/Stage';
import { Toolbar } from '../src/ui/Toolbar';

// Space held over a zoomed page with an overlaid reference; each case overrides only what it tests.
const mode = (over: Partial<Parameters<typeof stagePointerMode>[0]> = {}) =>
  stagePointerMode({ hasRef: true, split: false, moveRefBtn: false, spaceHeld: true, zoom: 2, ...over });

// Returns the opening tag of the Move reference button, found by its title.
const moveButton = (hasRef: boolean, split: boolean) => {
  // Static rendering calls no handlers, so only the props read during render matter.
  const props = { tool: 'liner', hasRef, split } as unknown as ComponentProps<typeof Toolbar>;
  return renderToStaticMarkup(createElement(Toolbar, props)).match(/<button[^>]*title="Move \/ zoom reference[^>]*>/)![0];
};

describe('stagePointerMode', () => {
  it('moves an overlaid reference with Space or the toggle, zoomed or not', () => {
    for (const zoom of [1, 2]) {
      expect(mode({ zoom })).toEqual({ moveRef: true, panMode: false });
      expect(mode({ zoom, spaceHeld: false, moveRefBtn: true })).toEqual({ moveRef: true, panMode: false });
    }
  });

  it('pans with Space in split view when zoomed, even with the toggle left on', () => {
    expect(mode({ split: true })).toEqual({ moveRef: false, panMode: true });
    expect(mode({ split: true, moveRefBtn: true })).toEqual({ moveRef: false, panMode: true });
  });

  it('pans with Space when zoomed with no reference', () => {
    expect(mode({ hasRef: false })).toEqual({ moveRef: false, panMode: true });
  });

  it('does neither when unzoomed in split view, or without Space', () => {
    expect(mode({ split: true, zoom: 1 })).toEqual({ moveRef: false, panMode: false });
    expect(mode({ split: true, spaceHeld: false, moveRefBtn: true })).toEqual({ moveRef: false, panMode: false });
    expect(mode({ hasRef: false, spaceHeld: false })).toEqual({ moveRef: false, panMode: false });
  });
});

describe('Toolbar Move reference button', () => {
  it('is enabled only for an overlaid reference', () => {
    expect(moveButton(true, false)).not.toContain('disabled');
    expect(moveButton(true, true)).toContain('disabled');
    expect(moveButton(false, false)).toContain('disabled');
  });
});
