// Exercise the toolbar's ink radio props and event handlers without a browser.
import { expect, it, vi } from 'vitest';
import { PALETTE, type ToolId } from '../src/engine/types';
import { Toolbar } from '../src/ui/Toolbar';
// Only native controls with keyboard handlers are exercised here.
type Control = React.ReactElement<{ onKeyDown: (event: object) => void; onClick: () => void }, string>;
// Read the actual controls in tab order around the palette.
function palette(color: string, tool: ToolId = 'liner') {
  // Supply the controlled ink settings and capture changes.
  const onColor = vi.fn<(color: string) => void>();
  const props: Partial<Parameters<typeof Toolbar>[0]> = { color, tool, onColor };
  const controls = Toolbar(props as Parameters<typeof Toolbar>[0]).props.children;
  // Locate the group by role so an eraser yields no swatches.
  const index = controls.findIndex((el: React.ReactElement<{ role?: string }>) => el?.props?.role === 'radiogroup');
  const group = controls[index]?.props;
  const buttons: Control[] = group?.children ?? [];
  // Model sibling focus targets for arrow navigation.
  const children = buttons.map(() => ({ focus: vi.fn() }));
  // Dispatch through the handler attached to the requested control.
  function press(control: Control, key: string, shiftKey = false) {
    // Mirror the DOM ancestry used by the handlers.
    const currentTarget = { parentElement: { children }, tagName: control.type.toUpperCase() };
    const event = { key, shiftKey, currentTarget, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    control.props.onKeyDown(event);
    return event;
  }
  return { group, buttons, children, onColor, press, controls, index };
}

// Check every name, checked state and tab stop, including a non-palette color.
it.each([2, -1])('exposes a single tab stop for selection %i', (selected) => {
  // Inspect the actual radio props for this ink value.
  const { group, buttons, onColor } = palette(PALETTE[selected]?.value ?? '#abcdef');
  expect(group['aria-label']).toBe('Ink color');
  expect(buttons).toHaveLength(PALETTE.length);
  // Compare each radio to the controlled color.
  PALETTE.forEach((color, i) => {
    // Only the matching color is checked.
    expect(buttons[i].props).toMatchObject({
      role: 'radio', 'aria-label': color.name, 'aria-checked': i === selected, tabIndex: i === Math.max(0, selected) ? 0 : -1,
    });
  });
  // Click a different swatch through its native activation handler.
  buttons[1].props.onClick();
  expect(onColor).toHaveBeenCalledWith(PALETTE[1].value);
});

// Exercise both axes and both wrap boundaries.
const moves = [
  ['ArrowDown', 1, 2], ['ArrowUp', 2, 1], ['ArrowLeft', 0, PALETTE.length - 1], ['ArrowRight', PALETTE.length - 1, 0],
] as const;

// Verify selection and focus move together without triggering app shortcuts.
it.each(moves)('%s moves focus and selects the adjacent ink', (key, from, to) => {
  // Dispatch the arrow on the currently selected radio.
  const { buttons, children, onColor, press } = palette(PALETTE[from].value);
  const event = press(buttons[from], key);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(event.stopPropagation).toHaveBeenCalledOnce();
  expect(children[to].focus).toHaveBeenCalledOnce();
  expect(onColor).toHaveBeenCalledWith(PALETTE[to].value);
});

// Keep browser defaults available for entering, leaving and activating the group.
it('protects Tab and Space from window shortcuts', () => {
  // Find the two controls bordering the group.
  const { buttons, controls, index, press } = palette(PALETTE[0].value);
  const opacity = controls[index - 1].props.children[1];
  // Check both entry directions and the focused radio.
  for (const event of [press(opacity, 'Tab'), press(controls[index + 1].props.children[0], 'Tab', true), press(buttons[0], 'Tab'), press(buttons[0], ' ')]) {
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(event.preventDefault).not.toHaveBeenCalled();
  }
});

// Neither eraser should expose the group.
it.each(['softEraser', 'hardEraser'] as const)('hides ink for %s', (tool) => {
  expect(palette(PALETTE[0].value, tool).group).toBeUndefined();
});
