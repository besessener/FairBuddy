import { crc32, deflateSync } from "node:zlib";

import type { Page } from "@playwright/test";

const RED = [200, 40, 40];
const GREEN = [40, 160, 40];
const BLUE = [40, 40, 200];
export const WIDTH = 600;
export const HEIGHT = 400;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

/** Three upright stripes, red, green and blue, as a file to choose: which part was taken shows in the colours. */
export function picture() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  // 8 bits each for red, green and blue.
  header.set([8, 2], 8);
  const line = [RED, GREEN, BLUE].flatMap((color) =>
    Array.from({ length: WIDTH / 3 }, () => color).flat(),
  );
  const rows = Array.from({ length: HEIGHT }, () => [0, ...line]).flat();
  return {
    name: "stripes.png",
    mimeType: "image/png",
    buffer: Buffer.concat([
      Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from(rows))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  };
}

/** What the site makes of a picture: small, square and a JPEG. Drawn on a page, because Node cannot. */
export async function smallPhoto(page: Page): Promise<Blob> {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(128, 128);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "teal";
    context.fillRect(0, 0, 128, 128);
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg" });
    return [...new Uint8Array(await jpeg.arrayBuffer())];
  });
  return new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });
}
