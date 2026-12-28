// Verify accessible tool names and selection states in both toolbar layouts.
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TOOL_INFO, type ToolId } from '../src/engine/types';
import { Toolbar } from '../src/ui/Toolbar';

// Check each button independently so missing or extra pressed states fail.
it.each([false, true])('exposes exactly one active tool and layer with compact=%s', (compact) => {
  // Vary the layer independently of each tool's default.
  for (const tool of Object.keys(TOOL_INFO) as ToolId[]) {
    for (const layer of ['construction', 'ink'] as const) {
      // Static rendering only needs the props used to produce markup.
      const props = { tool, layer, compact, size: 4, opacity: 1 } as ComponentProps<typeof Toolbar>;
      const html = renderToStaticMarkup(createElement(Toolbar, props));
      const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];

      // Match full tool names independently of shortcut titles and visible text.
      for (const [id, info] of Object.entries(TOOL_INFO)) {
        // Locate the named control even when only its icon is visible.
        const matches = buttons.filter((b) => b.includes(`aria-label="${info.label}"`));
        expect(matches).toHaveLength(1);
        expect(matches[0]).toContain(`aria-pressed="${id === tool}"`);
      }
      // Layer buttons use their visible text as their accessible name.
      for (const name of ['Construction', 'Ink']) {
        // Match the layer button without relying on its position.
        const matches = buttons.filter((b) => b.endsWith(`>${name}</button>`));
        expect(matches).toHaveLength(1);
        expect(matches[0]).toContain(`aria-pressed="${name.toLowerCase() === layer}"`);
      }
    }
  }
});
