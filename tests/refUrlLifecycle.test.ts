// Purpose: regression tests for the blob URLs of imported references and saved sketches.
// Responsibility: run the real App in Node with React hooks, the window and the database stubbed.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { LibraryPanel, SketchbookPanel } from '../src/ui/Panels';
import { Stage } from '../src/ui/Stage';
import { Toolbar } from '../src/ui/Toolbar';

// Hook values survive between renders in call order; effects are only collected.
const hooks = vi.hoisted(() => ({ slots: [] as any[], next: 0, effects: [] as (() => any)[] }));
// Swap React's hooks for slot-backed stand-ins.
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
    // Memos and callbacks are rebuilt each render.
    useMemo: (make: () => unknown) => make(),
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => any) => hooks.effects.push(fn),
  };
});

// In-memory rows standing in for the two IndexedDB stores.
const store = vi.hoisted(() => ({ imports: [] as any[], sketches: [] as any[], failPut: false }));
// Replace the database with the rows above.
vi.mock('../src/store/db', () => {
  let n = 0;
  return {
    newId: () => 'new' + ++n,
    db: {
      // Imports can be made to fail, as when storage is full.
      putImport: async (r: object) => {
        if (store.failPut) throw new Error('full');
        store.imports.push(r);
      },
      listImports: async () => [...store.imports],
      // Deletes drop the row, so the next listing omits it.
      deleteImport: async (id: string) => void (store.imports = store.imports.filter((r) => r.id !== id)),
      putSketch: async (r: object) => void store.sketches.push(r),
      listSketches: async () => [...store.sketches],
      deleteSketch: async (id: string) => void (store.sketches = store.sketches.filter((r) => r.id !== id)),
    },
  };
});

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

// Props of the first element of one component in a fresh render.
const props = (type: unknown) => find(render(), (el) => el.type === type)?.props;
// The reference currently handed to the stage.
const active = () => props(Stage).activeRef;
// Let the mocked database promises and their state updates finish.
const settle = () => new Promise((r) => setTimeout(r));

// Switch modes through the top bar, then return that mode's sidebar panel.
function open(label: 'Trace' | 'Sketch', panel: unknown) {
  find(render(), (el) => el.type === 'button' && [el.props.children].flat().includes(label)).props.onClick();
  return props(panel);
}

// Mount App, run its effects and wait for the first listing.
async function mount() {
  render();
  hooks.effects.forEach((run) => {
    // Some effects need browser APIs that are absent here; they are not under test.
    try { run(); } catch { /* not under test */ }
  });
  await settle();
}

// The URLs revoked so far.
const revoked = () => vi.mocked(URL.revokeObjectURL).mock.calls.map((c) => c[0]);
// A stored image row for either store.
const image = () => new Blob(['x'], { type: 'image/png' });

// Start each test with two rows per store and no component state.
beforeEach(() => {
  hooks.slots.length = 0;
  store.failPut = false;
  store.imports = ['a', 'b'].map((id) => ({ id, name: id, blob: image(), addedAt: 0 }));
  store.sketches = ['s', 't'].map((id) => ({ id, name: id, png: image(), createdAt: 0 }));
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:' + ++n);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.stubGlobal('window', { innerWidth: 1200, addEventListener() {}, removeEventListener() {}, setTimeout: () => 0, clearTimeout() {} });
});

// Restore the URL spies and the window.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Saving refreshes the sketchbook while one of its sketches is loaded.
it('keeps the active sketch URL when a new sketch is saved', async () => {
  await mount();
  const panel = open('Sketch', SketchbookPanel);
  panel.onOpen(panel.sketches[0]);
  const { url } = active();
  // A minimal engine that has something to save.
  props(Stage).onEngine({ isEmpty: () => false, exportCanvas: () => ({ toBlob: (done: (b: Blob) => void) => done(image()) }), timelapse: () => [] });
  await props(Toolbar).onSave();
  expect(props(SketchbookPanel).sketches).toHaveLength(3);
  expect(props(SketchbookPanel).urls.s).toBe(url);
  expect(active().url).toBe(url);
  expect(revoked()).toEqual([]);
});

// Only the deleted row may lose its URL.
it('keeps the active sketch on unrelated deletes and unloads it on its own delete', async () => {
  await mount();
  const panel = open('Sketch', SketchbookPanel);
  panel.onOpen(panel.sketches[0]);
  const { url } = active();
  const other = panel.urls.t;
  // Delete the sketch that is not loaded.
  await props(SketchbookPanel).onDelete('t');
  await settle();
  expect(active().url).toBe(url);
  expect(revoked()).toEqual([other]);
  // Delete the loaded one.
  await props(SketchbookPanel).onDelete('s');
  await settle();
  expect(active()).toBeNull();
  expect(revoked()).toEqual([other, url]);
});

// The import list follows the same rule.
it('keeps the active import on unrelated deletes and unloads it on its own delete', async () => {
  await mount();
  const panel = open('Trace', LibraryPanel);
  const [a, b] = panel.items.filter((r: any) => r.kind === 'import');
  panel.onPick(a);
  // Delete the import that is not loaded.
  await props(LibraryPanel).onDeleteImport(b.id);
  await settle();
  expect(active().url).toBe(a.url);
  expect(revoked()).toEqual([b.url]);
  // Delete the loaded one.
  await props(LibraryPanel).onDeleteImport(a.id);
  await settle();
  expect(active()).toBeNull();
  expect(revoked()).toEqual([b.url, a.url]);
});

// A second URL for the same import would never be revoked.
it.each([false, true])('creates one URL for an imported image (storage failure: %s)', async (fail) => {
  await mount();
  store.failPut = fail;
  vi.mocked(URL.createObjectURL).mockClear();
  const input = find(render(), (el) => el.type === 'input' && el.props.type === 'file');
  input.props.onChange({ target: { files: [image()], value: '' } });
  await settle();
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(active().url).toBe(vi.mocked(URL.createObjectURL).mock.results[0].value);
});
