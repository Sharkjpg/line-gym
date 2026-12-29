// Purpose: regression tests for how long App's toasts stay on screen.
// Responsibility: pick files through the real App on a fake clock and watch for the hide, a state update to null.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { db, type ImportedRef } from '../src/store/db';

// Run App without a renderer: every state setter is one spy and effects never start.
const update = vi.hoisted(() => vi.fn());
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, update],
  useRef: (current: unknown) => ({ current }),
  useMemo: (make: () => unknown) => make(),
  useCallback: (fn: unknown) => fn,
  useEffect: vi.fn(),
}));

// Fake the clock, window and storage; saves succeed unless a test rejects one.
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { innerWidth: 1200, setTimeout, clearTimeout });
  const rows: ImportedRef[] = [];
  vi.spyOn(db, 'putImport').mockImplementation(async (row) => String(rows.push(row)));
  vi.spyOn(db, 'listImports').mockResolvedValue(rows);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:1');
});

// Restore the fakes so they do not leak past a test.
afterEach(() => {
  update.mockClear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Return a picker for one App instance that imports an image without moving the clock.
function picker() {
  const input = App().props.children.find((el: any) => el?.props?.type === 'file');
  return async () => {
    input.props.onChange({ target: { files: [new File(['x'], 'a', { type: 'image/png' })], value: '' } });
    await vi.advanceTimersByTimeAsync(0);
  };
}

// Require the toast to survive until just before `ms` from now, then be hidden.
function expectHideAt(ms: number, before = ms - 1) {
  vi.advanceTimersByTime(before);
  expect(update).not.toHaveBeenCalledWith(null);
  vi.advanceTimersByTime(ms - before);
  expect(update).toHaveBeenCalledWith(null);
}

// Confirmations keep the short default; the failed-save warning, about lost work, stays longer.
it.each([[false, 2200, 2199], [true, 8000, 7900]])('with a failed save: %s, hides at %i ms', async (fails, ms, before) => {
  // Only the warning case rejects the write.
  if (fails) vi.mocked(db.putImport).mockRejectedValueOnce(new Error('Storage full'));
  await picker()();
  expectHideAt(ms, before);
});

// The warning's longer timer must not carry over to the message that replaces it.
it('hides a routine message that replaces a warning after 2200 ms', async () => {
  vi.mocked(db.putImport).mockRejectedValueOnce(new Error('Storage full'));
  const pick = picker();
  await pick();
  vi.advanceTimersByTime(1000);
  // The second import saves, so its confirmation replaces the warning.
  await pick();
  expect(update).toHaveBeenCalledWith('Image added to the reference layer');
  expectHideAt(2200);
});
