// Purpose: check that copyCanvasImage reports success or failure without ever throwing.
// Responsibility: drive the helper with a fake canvas and injected or stubbed clipboard writers in Node.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyCanvasImage } from '../src/engine/copyImage';

/** Canvas stand-in whose toBlob yields a blob of the requested type, or null when encoding "fails". */
const fakeCanvas = (ok = true) => ({
  toBlob: (cb: BlobCallback, type?: string) => cb(ok ? new Blob(['png'], { type }) : null),
});

describe('copyCanvasImage', () => {
  // Some tests stub browser globals; remove them so the others see plain Node.
  afterEach(() => vi.unstubAllGlobals());

  // The injected writer must receive exactly one PNG blob.
  it('writes an image/png blob and reports success', async () => {
    const write = vi.fn(async (_png: Blob) => {});
    expect(await copyCanvasImage(fakeCanvas(), write)).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0].type).toBe('image/png');
  });

  // A failed encode must not touch what is already on the clipboard.
  it('fails without writing when the blob is null', async () => {
    const write = vi.fn(async (_png: Blob) => {});
    expect(await copyCanvasImage(fakeCanvas(false), write)).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  // A refused write becomes a false result, not a rejection.
  it('fails when the write is rejected', async () => {
    expect(await copyCanvasImage(fakeCanvas(), () => Promise.reject(new Error('denied')))).toBe(false);
  });

  // The default writer must wrap the blob in a ClipboardItem keyed by image/png.
  it('uses navigator.clipboard with an image/png item by default', async () => {
    const write = vi.fn(async (_items: { data: Record<string, Blob> }[]) => {});
    vi.stubGlobal('navigator', { clipboard: { write } });
    vi.stubGlobal('ClipboardItem', class { constructor(public data: Record<string, Blob>) {} });
    expect(await copyCanvasImage(fakeCanvas())).toBe(true);
    expect(Object.keys(write.mock.calls[0][0][0].data)).toEqual(['image/png']);
  });
});
