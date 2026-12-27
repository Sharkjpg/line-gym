// Purpose: regression tests for App's toast timing and its window blur handling.
// Responsibility: run the real App function in Node across renders, with React hooks and the window stubbed.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { MeasureOverlay } from '../src/ui/MeasureOverlay';
import { Stage } from '../src/ui/Stage';
import { Toolbar } from '../src/ui/Toolbar';

// Hook values survive between renders in call order, as React keeps them; effects are only collected.
const hooks = vi.hoisted(() => ({ slots: [] as any[], next: 0, effects: [] as (() => any)[] }));
vi.mock('react', async (original) => {
  // Create the slot on first use, then hand back the same one on later renders.
  const slot = (make: () => unknown) => {
    const i = hooks.next++;
    if (!(i in hooks.slots)) hooks.slots[i] = make();
    return hooks.slots[i];
  };
  return {
    ...(await original<object>()),
    // State setters write to the slot, so the next render shows the change.
    useState: (initial: unknown) => {
      const s = slot(() => {
        const state = {
          value: typeof initial === 'function' ? initial() : initial,
          set: (v: unknown) => void (state.value = typeof v === 'function' ? v(state.value) : v),
        };
        return state;
      }) as { value: unknown; set: (v: unknown) => void };
      return [s.value, s.set];
    },
    useRef: (current: unknown) => slot(() => ({ current })),
    // Memos and callbacks are rebuilt each render, which is enough for reading the tree.
    useMemo: (make: () => unknown) => make(),
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => any) => hooks.effects.push(fn),
  };
});

// Window listeners by event type, so the tests can fire events and count what cleanup leaves behind.
const listeners = new Map<string, Set<(e: object) => void>>();
// Fire an event at every listener of one type; a type nobody listens to does nothing.
const emit = (type: string, event: object = {}) => listeners.get(type)?.forEach((fn) => fn(event));
// A key event with only the fields App and its hold bindings read.
const press = (key: string) => emit('keydown', { key, repeat: false, timeStamp: 0, preventDefault() {} });

/** Render App again from the kept hook values. */
function render() {
  hooks.next = 0;
  hooks.effects.length = 0;
  return App();
}

/** Find the first element matching `test` in an unrendered React tree. */
function find(node: any, test: (el: any) => boolean): any {
  if (Array.isArray(node)) return node.map((n) => find(n, test)).find(Boolean);
  if (!node?.props) return undefined;
  return test(node) ? node : find(node.props.children, test);
}

/** Render once and run its effects, returning their cleanups. */
function mount() {
  render();
  return hooks.effects.map((run) => {
    // Some effects need browser APIs that are absent here; they are not under test.
    try { return run(); } catch { return undefined; }
  });
}

beforeEach(() => {
  // Each test starts from a fresh component and an empty window.
  hooks.slots.length = 0;
  listeners.clear();
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    innerWidth: 1200,
    addEventListener: (type: string, fn: (e: object) => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
    removeEventListener: (type: string, fn: (e: object) => void) => listeners.get(type)?.delete(fn),
    // Forward to the fake clock.
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  });
});

// Restore the real clock and window so the fakes do not leak past a test.
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// A repeat must restart the timer, so the first call's timeout cannot hide the newer toast early.
it('gives a repeated toast the full 2.2 s from its latest call', () => {
  mount();
  // Re-render and look for the message in the tree, which shows whether the toast is still up.
  const shown = () => !!find(render(), (el) => String(el.props.children).startsWith('Cleared the ink layer'));
  // C clears the layer and shows the same message each time.
  press('c');
  vi.advanceTimersByTime(2000);
  press('c');
  // Past the first call's deadline, the repeat must still be on screen.
  vi.advanceTimersByTime(2199);
  expect(shown()).toBe(true);
  // It goes exactly when its own time is up.
  vi.advanceTimersByTime(1);
  expect(shown()).toBe(false);
});

// Losing focus swallows keyup, so blur has to end every hold and unmounting has to detach its listeners.
it('ends the Space, E and M holds on blur and removes every blur listener on cleanup', () => {
  const cleanups = mount();
  // Read each hold from what it changes on screen.
  const state = () => {
    const tree = render();
    return {
      space: find(tree, (el) => el.type === Stage).props.panMode,
      tool: find(tree, (el) => el.type === Toolbar).props.tool,
      measuring: !!find(tree, (el) => el.type === MeasureOverlay),
    };
  };
  // Space only pans a zoomed page when no reference is loaded, so zoom in first.
  press('+');
  press(' ');
  press('e');
  press('m');
  expect(state()).toEqual({ space: true, tool: 'softEraser', measuring: true });

  // Focus loss arrives with no keyup for any of the three keys.
  emit('blur');
  expect(state()).toEqual({ space: false, tool: 'liner', measuring: false });

  // Unmounting must leave no blur listener behind, named or anonymous.
  cleanups.forEach((cleanup) => typeof cleanup === 'function' && cleanup());
  expect(listeners.get('blur')?.size).toBe(0);
});
