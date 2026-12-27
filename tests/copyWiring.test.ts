// Purpose: check the wiring from the Copy button and Ctrl+Shift+C to the clipboard PNG.
// Responsibility: run the real App and Toolbar functions in Node, with React hooks and browser globals stubbed.
import { expect, it, vi } from 'vitest';
import App from '../src/App';
import { DrawingEngine, type BrushState } from '../src/engine/DrawingEngine';
import { Toolbar } from '../src/ui/Toolbar';

// Effects are collected, not run by React, so the test can attach App's key listener itself.
const effects = vi.hoisted(() => [] as (() => unknown)[]);
// One render needs no real state: hooks hand back their initial values.
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (v: unknown) => [typeof v === 'function' ? v() : v, () => {}],
  useRef: (current: unknown) => ({ current }),
  useMemo: (make: () => unknown) => make(),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => unknown) => effects.push(fn),
}));

/** Canvas that records paper fills and layer alphas, then encodes them as its "PNG". */
function fakeCanvas() {
  const fills: string[] = [], alphas: number[] = [];
  const ctx = { globalAlpha: 1, fillStyle: '', fillRect: () => fills.push(ctx.fillStyle), drawImage: () => alphas.push(ctx.globalAlpha), save() {}, restore() {}, setTransform() {} };
  // Encode the recorded draw calls as the blob, so the test can read back what was painted.
  const toBlob = (cb: BlobCallback) => cb(new Blob([JSON.stringify({ fills, alphas })]));
  return { style: {}, getContext: () => ctx, remove() {}, toBlob };
}

/** Find the first element matching `test` in an unrendered React tree. */
function find(node: any, test: (el: any) => boolean): any {
  if (Array.isArray(node)) return node.map((n) => find(n, test)).find(Boolean);
  if (!node?.props) return undefined;
  return test(node) ? node : find(node.props.children, test);
}

it('copies with paper from a click or Ctrl+Shift+C, and without it from Shift+click', async () => {
  // Capture key listeners and the blob promise given to the system clipboard.
  const keys: ((e: object) => void)[] = [], copied: Promise<Blob>[] = [];
  // clearTimeout is here because the toast after a copy cancels the previous hide.
  vi.stubGlobal('window', { innerWidth: 1200, addEventListener: (type: string, fn: (e: object) => void) => type === 'keydown' && keys.push(fn), setTimeout: () => 0, clearTimeout() {} });
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal('ClipboardItem', class { constructor(public items: Record<string, Promise<Blob>>) {} });
  vi.stubGlobal('navigator', { clipboard: { write: async ([item]: any) => void copied.push(item.items['image/png']) } });

  // Render once, then give App a real engine with a dimmed layer through its canvas callback.
  const tree = App();
  const engine = new DrawingEngine({ style: {}, appendChild() {}, addEventListener() {} } as unknown as HTMLElement, {} as BrushState);
  engine.setLayerOpacity('construction', 0.25);
  find(tree, (el) => el.props.onEngine).props.onEngine(engine);
  const toolbar = Toolbar(find(tree, (el) => el.type === Toolbar).props);
  const button = find(toolbar, (el) => el.props.title?.startsWith('Copy image'));
  // Other effects need browser APIs that are absent here; only the key listener matters.
  effects.forEach((run) => { try { run(); } catch { /* unrelated effect */ } });

  // An ordinary click on Copy must keep the paper background.
  button.props.onClick({ shiftKey: false });
  button.props.onClick({ shiftKey: true });
  // The event itself has shiftKey set; forwarding it to copyImage would wrongly drop the paper.
  keys.forEach((press) => press({ key: 'C', ctrlKey: true, shiftKey: true, preventDefault() {} }));

  // Order: ordinary click, Shift+click, shortcut. Layer opacity is the same in all three.
  const pngs = await Promise.all(copied.map(async (png) => JSON.parse(await (await png).text())));
  const paper = { fills: ['#16161a'], alphas: [0.25, 1] };
  expect(pngs).toEqual([paper, { ...paper, fills: [] }, paper]);
  vi.unstubAllGlobals();
});
