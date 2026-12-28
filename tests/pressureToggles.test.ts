// Check the pressure buttons' accessible states and independent click handlers.
import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { Toolbar } from '../src/ui/Toolbar';

// Limit traversal to the button props these checks use.
type Button = Pick<ComponentProps<'button'>, 'title' | 'children' | 'aria-label' | 'aria-pressed' | 'disabled'> & { onClick?: () => void };

// Collect button props without losing the real click handlers to static rendering.
function buttons(node: ReactNode): Button[] {
  // React flattens the mapped choices alongside their siblings.
  const result: Button[] = [];
  for (const child of Children.toArray(node)) {
    // Skip text and descend through containers.
    if (!isValidElement<Button>(child)) continue;
    if (child.type === 'button') result.push(child.props);
    else result.push(...buttons(child.props.children));
  }
  return result;
}

// Exercise each toggle with the other setting both on and off.
it.each([[false, false], [false, true], [true, false], [true, true]])(
  'keeps pressure controls independent for width=%s and opacity=%s',
  // Supply only the props read during rendering and pressure clicks.
  (pressureWidth, pressureOpacity) => {
    // Record each setting separately to catch crossed handlers.
    const onPressureWidth = vi.fn(), onPressureOpacity = vi.fn();
    const controls = buttons(Toolbar({
      tool: 'liner', size: 2, opacity: 1, pressureWidth, pressureOpacity, onPressureWidth, onPressureOpacity,
    } as unknown as ComponentProps<typeof Toolbar>));

    // Match by tooltip so swapped accessible names also fail.
    for (const [title, pressed, change, other] of [
      ['Pressure controls width', pressureWidth, onPressureWidth, onPressureOpacity],
      ['Pressure controls opacity', pressureOpacity, onPressureOpacity, onPressureWidth],
    ] as const) {
      // Find the button by its original tooltip.
      const toggle = controls.find(button => button.title === title);
      expect(toggle).toMatchObject({ 'aria-label': title, 'aria-pressed': pressed });
      toggle?.onClick?.();
      expect(change).toHaveBeenCalledExactlyOnceWith(!pressed);
      expect(other).not.toHaveBeenCalled();
      change.mockClear();
    }

    // All three feel choices require at least one pressure setting.
    for (const children of ['soft', 'normal', 'firm']) {
      expect(controls).toContainEqual(expect.objectContaining({ children, disabled: !pressureWidth && !pressureOpacity }));
    }
  },
);
