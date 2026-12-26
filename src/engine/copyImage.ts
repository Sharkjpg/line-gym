// Purpose: put a flattened drawing on the system clipboard as a PNG image.
// Responsibility: encode the canvas and hand the blob to a clipboard writer; callers do the flattening and messages.

/** Stores a PNG blob on a clipboard; rejects when the write is refused. */
export type ImageWriter = (png: Blob) => Promise<void>;

/** Real clipboard writer. Async, so a missing Clipboard API becomes a rejection instead of a synchronous throw. */
const writeToClipboard: ImageWriter = async (png) => {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
};

/** Copy `canvas` as a PNG. Resolves to true on success and false on any failure; it never rejects. */
export async function copyCanvasImage(canvas: Pick<HTMLCanvasElement, 'toBlob'>, write: ImageWriter = writeToClipboard): Promise<boolean> {
  try {
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    // Browsers pass null when the canvas cannot be encoded, so there is nothing to write.
    if (!png) return false;
    await write(png);
    return true;
  } catch {
    // Permission denied, unfocused page or no Clipboard API: the caller only needs to know it failed.
    return false;
  }
}
