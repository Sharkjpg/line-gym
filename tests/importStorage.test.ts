// Exercise batch storage warnings through App's file picker.
import { isValidElement, type InputHTMLAttributes } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { db, type ImportedRef } from '../src/store/db';

// Capture the selected reference and toast from a single render.
const update = vi.fn();
// Run App without mounting the canvas or starting effects.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  // Evaluate lazy initializers as React does on mount.
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, update],
  // Preserve initial ref values.
  useRef: (current: unknown) => ({ current }),
  // Compute derived values once.
  useMemo: (make: () => unknown) => make(),
  // Keep the real event handlers.
  useCallback: (fn: unknown) => fn,
  useEffect: vi.fn(),
}));

// Isolate each batch and restore the browser and storage APIs.
afterEach(() => {
  update.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Reject the first N writes so partial failure still ends with a saved image.
it.each([0, 1, 3])('reports %i failed saves out of three and shows the last image', async (failed) => {
  vi.stubGlobal('window', { innerWidth: 1200, setTimeout: vi.fn(), clearTimeout: vi.fn() });
  const rows: ImportedRef[] = [];
  let attempts = 0;
  // Only successful writes appear in the refreshed library.
  const put = vi.spyOn(db, 'putImport').mockImplementation(async (row) => {
    if (attempts++ < failed) throw new Error('Storage full');
    rows.push(row);
    return row.id;
  });
  // Return the saved rows and give each URL a distinct identity.
  vi.spyOn(db, 'listImports').mockResolvedValue(rows);
  let urls = 0;
  // Track temporary and cached URLs without allocating real ones.
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:' + ++urls);

  // Select three distinct images through the file input.
  const files = ['a', 'b', 'c'].map((name) => new File(['x'], name, { type: 'image/png' }));
  // Locate the picker among the root's children.
  const input = App().props.children.find((el: unknown) =>
    isValidElement<InputHTMLAttributes<HTMLInputElement>>(el) && el.props.type === 'file');
  input.props.onChange({ target: { files, value: '' } });
  await new Promise(setImmediate);

  // Saved images reuse their listed URL. Only a failed last image needs a fallback.
  expect(put).toHaveBeenCalledTimes(3);
  expect(urls).toBe(failed === 3 ? 1 : 3 - failed);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ title: 'c', url: 'blob:' + urls }));
  // A successful final write must never mask an earlier failure.
  const success = 'Image added to the reference layer';
  if (failed) {
    const count = failed === 1 ? "1 image couldn't be saved." : "3 images couldn't be saved.";
    expect(update).toHaveBeenCalledWith(count + " Unsaved images will be lost when you close the app.");
    expect(update).not.toHaveBeenCalledWith(success);
  // Expect the success message when every image was saved.
  } else {
    expect(update).toHaveBeenCalledWith(success);
  }
});
