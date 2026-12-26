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

  // The browser must receive the write before the gesture ends, even with a pending encode.
  it('starts the native write synchronously with a promised PNG', async () => {
    type Data = Record<string, Promise<Blob>>;
    const write = vi.fn(async ([item]: { data: Data }[]) => { await item.data['image/png']; });
    vi.stubGlobal('navigator', { clipboard: { write } });
    vi.stubGlobal('ClipboardItem', class { constructor(public data: Data) {} });
    // Hold the encoder callback until the clipboard has received the item.
    let finish!: BlobCallback;
    const result = copyCanvasImage({ toBlob: (cb) => { finish = cb; } });
    expect(write).toHaveBeenCalledTimes(1);
    const png = write.mock.calls[0][0][0].data['image/png'];
    expect(png).toBeInstanceOf(Promise);
    const blob = new Blob(['png'], { type: 'image/png' });
    finish(blob);
    expect(await result).toBe(true);
    expect(await png).toBe(blob);
  });
});
