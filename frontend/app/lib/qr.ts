type Data = string | Uint8Array<ArrayBuffer>;
type Bitmap = { size: number; get(x: number, y: number): boolean };

const QUIET_ZONE = 4;
const PIXELS = 12;

/** Horizontal runs of dark modules, top to bottom. */
function runs(bitmap: Bitmap): { x: number; y: number; width: number }[] {
  const out = [];
  for (let y = 0; y < bitmap.size; y++) {
    for (let x = 0; x < bitmap.size; x++) {
      const start = x;
      while (bitmap.get(x, y)) x++;
      if (x > start) out.push({ x: start, y, width: x - start });
    }
  }
  return out;
}

async function draw(data: Data): Promise<Bitmap> {
  const { correction, generate, mode } = await import("lean-qr");
  // Always bytes: the automatic mode writes umlauts in ISO 8859-1, but bank codes promise UTF-8.
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  // Level M and version 13 are what the bank standard allows.
  return generate(mode.bytes(bytes), {
    minCorrectionLevel: correction.M,
    maxCorrectionLevel: correction.M,
    maxVersion: 13,
  });
}

/** `size` in modules without the quiet zone of 4, `path` for an SVG with one unit per module. */
export async function encodeQr(
  data: Data,
): Promise<{ size: number; path: string }> {
  const bitmap = await draw(data);
  const path = runs(bitmap)
    .map(({ x, y, width }) => `M${x} ${y}h${width}v1h-${width}z`)
    .join("");
  return { size: bitmap.size, path };
}

/** The same code as a picture to share, black on white with its quiet zone. */
export async function qrPng(data: Data): Promise<Blob> {
  const bitmap = await draw(data);
  const side = (bitmap.size + 2 * QUIET_ZONE) * PIXELS;
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, side, side);
  context.fillStyle = "#000";
  for (const { x, y, width } of runs(bitmap)) {
    context.fillRect(
      (x + QUIET_ZONE) * PIXELS,
      (y + QUIET_ZONE) * PIXELS,
      width * PIXELS,
      PIXELS,
    );
  }
  return canvas.convertToBlob({ type: "image/png" });
}
