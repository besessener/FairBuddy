import { type Crop, middleOf } from "./crop";
import { LIMITS } from "./domain/limits";

export const MAX_INPUT_BYTES = 25_000_000;

type Kind = "receipt" | "group" | "face";
type Step = { side: number; quality: number };
/** Tried in this order until the picture is small enough. */
const STEPS: Record<Kind, [Step, ...Step[]]> = {
  receipt: [
    { side: LIMITS.receiptSide, quality: 0.8 },
    { side: LIMITS.receiptSide, quality: 0.65 },
    { side: LIMITS.receiptSide, quality: 0.5 },
    { side: 1200, quality: 0.5 },
  ],
  group: [{ side: LIMITS.groupSide, quality: 0.8 }],
  face: [
    { side: LIMITS.faceSide, quality: 0.85 },
    { side: LIMITS.faceSide, quality: 0.7 },
    { side: LIMITS.faceSide, quality: 0.5 },
  ],
};
/** Small enough, and what the storage takes at most. */
const BYTES: Record<Kind, [enough: number, most: number]> = {
  receipt: [400_000, LIMITS.imageBytes],
  group: [400_000, LIMITS.imageBytes],
  face: [LIMITS.faceBytes, LIMITS.faceBytes],
};

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("type");
  }
}

/** Its size as it is seen. Rejects like `prepareImage`: also a file that `<img>` shows can be none, such as an SVG. */
export async function measure(
  file: File,
): Promise<{ width: number; height: number }> {
  const picture = await decode(file);
  const { width, height } = picture;
  picture.close();
  return { width, height };
}

/** Draws the part of the picture that is kept, never larger than it is. New pixels carry no location data. */
function render(
  picture: ImageBitmap,
  crop: Crop | null,
  { side, quality }: Step,
): Promise<Blob> {
  const { left, top } = crop ?? { left: 0, top: 0 };
  const width = crop?.side ?? picture.width;
  const height = crop?.side ?? picture.height;
  const scale = Math.min(1, side / Math.max(width, height));
  const target = [width, height].map((length) =>
    Math.max(1, Math.round(length * scale)),
  ) as [number, number];
  const canvas = new OffscreenCanvas(...target);
  const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  context.fillStyle = "#fff"; // JPEG has no transparency: it would turn black
  context.fillRect(0, 0, ...target);
  context.imageSmoothingQuality = "high";
  const from = [Math.floor(left), Math.floor(top), width, height] as const;
  context.drawImage(picture, ...from, 0, 0, ...target);
  return canvas.convertToBlob({ type: "image/jpeg", quality });
}

/**
 * A small JPEG: all of a receipt, else a square, the one in the middle unless `chosen` is another one. Rejects with an
 * `Error` whose message is "type" (no picture) or "size" (too large).
 */
export async function prepareImage(
  file: File,
  kind: Kind,
  chosen?: Crop,
): Promise<Blob> {
  if (file.size > MAX_INPUT_BYTES) throw new Error("size");
  const picture = await decode(file);
  try {
    const crop = kind === "receipt" ? null : (chosen ?? middleOf(picture));
    const [enough, most] = BYTES[kind];
    const [first, ...smaller] = STEPS[kind];
    let jpeg = await render(picture, crop, first);
    for (const step of smaller) {
      if (jpeg.size <= enough) break;
      jpeg = await render(picture, crop, step);
    }
    if (jpeg.size > most) throw new Error("size");
    return jpeg;
  } finally {
    picture.close();
  }
}
