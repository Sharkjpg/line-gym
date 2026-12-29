// Check that every import storage rejects stays listed, pickable and removable for the session.
import { isValidElement, type ReactElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { db, type ImportedRef } from '../src/store/db';
import type { RefItem } from '../src/library';

// State slots kept between renders, so a later render sees earlier updates.
const state = vi.hoisted(() => ({ slots: [] as unknown[], next: 0 }));
// Run App without mounting the canvas or starting effects.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  // Initialise each slot once and apply both value and updater forms.
  useState: (initial: unknown) => {
    const i = state.next++;
    // Only an empty slot takes the initial value, so updates survive a re-render.
    if (!(i in state.slots)) state.slots[i] = typeof initial === 'function' ? initial() : initial;
    // Store the update for the next render.
    const set = (value: unknown) => {
      state.slots[i] = typeof value === 'function' ? value(state.slots[i]) : value;
    };
    return [state.slots[i], set];
  },
  // Preserve initial ref values.
  useRef: (current: unknown) => ({ current }),
  // Compute derived values on every render.
  useMemo: (make: () => unknown) => make(),
  // Keep the real event handlers.
  useCallback: (fn: unknown) => fn,
  useEffect: vi.fn(),
}));

// Props read from the rendered elements.
type Props = {
  children?: unknown;
  type?: string;
  onClick?: () => void;
  onChange?: (e: unknown) => void;
  items: RefItem[];
  activeId?: string;
  onPick: (r: RefItem) => void;
  onDeleteImport: (id: string) => Promise<void>;
};

// Search the element tree depth first for the first match.
function find(node: unknown, match: (el: ReactElement<Props>) => boolean): ReactElement<Props> | undefined {
  // Arrays hold sibling elements.
  if (Array.isArray(node)) return node.map((n) => find(n, match)).find(Boolean);
  if (!isValidElement<Props>(node)) return;
  return match(node) ? node : find(node.props.children, match);
}

// Render App again from the kept state.
const render = () => {
  state.next = 0;
  return App();
};
// The library sidebar holds the reference list and its actions.
const library = () => find(render(), (el) => !!el.props.onDeleteImport)!.props;
// Only imports matter here, not the bundled references.
const imported = () => library().items.filter((r) => r.kind === 'import');
// Let the import's pending promises finish.
const settle = () => new Promise(setImmediate);

// Select images through the file input.
async function pick(...names: string[]) {
  // One small PNG per name, sent to the picker's change handler.
  const files = names.map((name) => new File(['x'], name, { type: 'image/png' }));
  find(render(), (el) => el.props.type === 'file')!.props.onChange!({ target: { files, value: '' } });
  await settle();
}

// Saved rows and the number of writes still to reject.
let rows: ImportedRef[];
let rejections: number;

// Fake the browser and storage, then open the tracing studio.
beforeEach(() => {
  // Start every test with empty state and storage.
  state.slots = [];
  rows = [];
  rejections = 0;
  vi.stubGlobal('window', { innerWidth: 1200, setTimeout: vi.fn(), clearTimeout: vi.fn() });
  // Reject the requested number of writes, then store the rest.
  vi.spyOn(db, 'putImport').mockImplementation(async (row) => {
    if (rejections-- > 0) throw new Error('Storage full');
    rows.push(row);
    return row.id;
  });
  // List a copy, as a fresh database read would.
  vi.spyOn(db, 'listImports').mockImplementation(async () => [...rows]);
  vi.spyOn(db, 'deleteImport').mockResolvedValue(undefined);
  let urls = 0;
  // Give every URL a distinct identity without allocating real ones.
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:' + ++urls);
  // Record revocations without touching real URLs.
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  // The mode buttons are the only way into the library.
  const button = find(render(), (el) => el.type === 'button' && el.key === 'library')!;
  button.props.onClick!();
});

// Restore the browser and storage APIs.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Every rejected write keeps its own usable item.
it('lists all three rejected images and shows the third', async () => {
  rejections = 3;
  await pick('a', 'b', 'c');
  // All three are listed separately and the last is active.
  const items = imported();
  expect(items.map((r) => r.title).sort()).toEqual(['a', 'b', 'c']);
  expect(new Set(items.map((r) => r.url)).size).toBe(3);
  expect(library().activeId).toBe(items.find((r) => r.title === 'c')!.id);
  // An earlier image can be picked again, and the last one is still listed.
  library().onPick(items.find((r) => r.title === 'a')!);
  expect(library().activeId).toBe(items.find((r) => r.title === 'a')!.id);
  expect(imported()).toHaveLength(3);
});

// Session and stored items are listed side by side.
it('lists one rejected and two saved images without duplicates', async () => {
  // Only the first write fails.
  rejections = 1;
  await pick('a', 'b', 'c');
  const items = imported();
  expect(items.map((r) => r.title).sort()).toEqual(['a', 'b', 'c']);
  expect(new Set(items.map((r) => r.id)).size).toBe(3);
  expect(URL.createObjectURL).toHaveBeenCalledTimes(3);
});

// A later import reloads the stored list.
it('keeps session items and their URLs across a refresh', async () => {
  // Two session items first, then a saved import that reloads the list.
  rejections = 2;
  await pick('a', 'b');
  const before = imported();
  await pick('c');
  // The earlier items are unchanged and nothing was revoked.
  expect(db.listImports).toHaveBeenCalledTimes(2);
  expect(imported()).toEqual(expect.arrayContaining(before));
  expect(imported()).toHaveLength(3);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
});

// Removing the active session item also clears the selection.
it('revokes a deleted session item URL once', async () => {
  // Delete the selected one of two session items.
  rejections = 2;
  await pick('a', 'b');
  const active = imported().find((r) => r.id === library().activeId)!;
  await library().onDeleteImport(active.id);
  await settle();
  // Only that item and its URL are gone, without a database call.
  expect(imported().map((r) => r.title)).toEqual(['a']);
  expect(library().activeId).toBeUndefined();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(active.url);
  expect(db.deleteImport).not.toHaveBeenCalled();
});
