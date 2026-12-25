import { LIMITS } from "./domain/limits";

const MAX_INPUT_BYTES = 25_000_000;
const TARGET_BYTES = 400_000;

type Kind = "receipt" | "group";
type Step = { side: number; quality: number };
/** Tried in this order until the picture is small enough. */
const STEPS: Record<Kind, [Step, ...Step[]]> = {
  receipt: [
    { side: 1600, quality: 0.8 },
    { side: 1600, quality: 0.65 },
    { side: 1600, quality: 0.5 },
    { side: 1200, quality: 0.5 },
  ],
  group: [{ side: 512, quality: 0.8 }],
};

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("type");
  }
}

/** Draws the part of the picture that is kept, never larger than it is. New pixels carry no location data. */
function render(
  picture: ImageBitmap,
  kind: Kind,
  { side, quality }: Step,
): Promise<Blob> {
  const square = Math.min(picture.width, picture.height);
  const [width, height] =
    kind === "group" ? [square, square] : [picture.width, picture.height];
  const scale = Math.min(1, side / Math.max(width, height));
  const target = [width, height].map((length) =>
    Math.max(1, Math.round(length * scale)),
  ) as [number, number];
  const canvas = new OffscreenCanvas(...target);
  const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  context.fillStyle = "#fff"; // JPEG has no transparency: it would turn black
  context.fillRect(0, 0, ...target);
  const left = Math.floor((picture.width - width) / 2);
  const top = Math.floor((picture.height - height) / 2);
  context.drawImage(picture, left, top, width, height, 0, 0, ...target);
  return canvas.convertToBlob({ type: "image/jpeg", quality });
}

/** A small JPEG. Rejects with an `Error` whose message is "type" (no picture) or "size" (too large). */
export async function prepareImage(file: File, kind: Kind): Promise<Blob> {
  if (file.size > MAX_INPUT_BYTES) throw new Error("size");
  const picture = await decode(file);
  try {
    const [first, ...smaller] = STEPS[kind];
    let jpeg = await render(picture, kind, first);
    for (const step of smaller) {
      if (jpeg.size <= TARGET_BYTES) break;
      jpeg = await render(picture, kind, step);
    }
    if (jpeg.size > LIMITS.imageBytes) throw new Error("size");
    return jpeg;
  } finally {
    picture.close();
  }
}
