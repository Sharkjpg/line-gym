// Purpose: check that the construction layer opacity an artist sets survives an app restart.
// Responsibility: run the real settings store and App in Node, with localStorage and React hooks stubbed.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App';
import { defaultSettings, loadSettings, saveSettings } from '../src/store/settings';
import { LayersPanel } from '../src/ui/Panels';

// One render needs no real state: setters only apply the update and record the result.
const updates = vi.hoisted(() => [] as unknown[]);
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  // Resolve lazy initial values, so App reads the stubbed storage as it would at launch.
  useState: (v: unknown) => {
    const value = typeof v === 'function' ? v() : v;
    return [value, (next: unknown) => updates.push(typeof next === 'function' ? next(value) : next)];
  },
  useRef: (current: unknown) => ({ current }),
  useMemo: (make: () => unknown) => make(),
  useCallback: (fn: unknown) => fn,
  useEffect: () => {},
}));

// A fresh in-memory localStorage for every case.
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});
// Stubs must not leak into the next case.
afterEach(() => vi.unstubAllGlobals());

/** Store `saved` as raw JSON under the app's key, then load it as a restart would. */
function loadRaw(saved: string) {
  // Saving once reveals the key without repeating it here.
  saveSettings(defaultSettings());
  store.set([...store.keys()][0], saved);
  return loadSettings();
}

/** Find the first element matching `test` in an unrendered React tree. */
function find(node: any, test: (el: any) => boolean): any {
  if (Array.isArray(node)) return node.map((n) => find(n, test)).find(Boolean);
  if (!node?.props) return undefined;
  return test(node) ? node : find(node.props.children, test);
}

// The round trip through storage is what a restart does.
it('keeps a saved opacity of 0.35', () => {
  saveSettings({ ...defaultSettings(), constructionOpacity: 0.35 });
  expect(loadSettings().constructionOpacity).toBe(0.35);
});

// Settings from older versions have no opacity field.
it('gives older settings 0.8 and keeps their other values', () => {
  expect(loadRaw('{"smoothing":0.6}')).toMatchObject({ constructionOpacity: 0.8, smoothing: 0.6 });
});

// 1e999 parses to Infinity; the rest are wrong types or outside 0 to 1.
it.each(['"0.5"', 'null', '1e999', '-0.1', '1.1'])('replaces the invalid opacity %s with 0.8', (bad) => {
  expect(loadRaw(`{"constructionOpacity":${bad}}`).constructionOpacity).toBe(0.8);
});

// The slider must show the saved value and write the new one back into settings.
it('connects the Layers slider to the saved setting', () => {
  saveSettings({ ...defaultSettings(), constructionOpacity: 0.35 });
  vi.stubGlobal('window', { innerWidth: 1200 });
  const panel = find(App(), (el) => el.type === LayersPanel);
  expect(panel.props.constructionOpacity).toBe(0.35);

  // Moving the control must produce settings that carry the new opacity.
  panel.props.onConstructionOpacity(0.55);
  expect(updates.at(-1)).toMatchObject({ constructionOpacity: 0.55 });
});
