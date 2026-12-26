// Purpose: put a flattened drawing on the system clipboard as a PNG image.
// Responsibility: encode the canvas and hand the blob to a clipboard writer; callers do the flattening and messages.

/** Stores a PNG blob on a clipboard; rejects when the write is refused. */
export type ImageWriter = (png: Blob) => Promise<void>;

/** Start the native write during the gesture, even when PNG encoding finishes later. */
export async function copyCanvasImage(canvas: Pick<HTMLCanvasElement, 'toBlob'>, write?: ImageWriter): Promise<boolean> {
  try {
    // Reject null encodings so a clipboard item can never resolve to invalid image data.
    const png = new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
    });
    if (write) {
      // Injected writers consume a complete blob and must skip failed encodings.
      await write(await png);
    } else {
      // Observe failures even if the clipboard API throws before accepting the promise.
      void png.catch(() => {});
      // Pass the pending PNG directly so user activation is still available to WebKit.
      const item = new ClipboardItem({ 'image/png': png });
      await Promise.all([png, navigator.clipboard.write([item])]);
    }
    return true;
  } catch {
    // Permission denied, unfocused page or no Clipboard API: the caller only needs to know it failed.
    return false;
  }
}
