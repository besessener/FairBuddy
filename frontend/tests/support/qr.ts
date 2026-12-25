import { expect, type Locator } from "@playwright/test";
import jsQR from "jsqr";

/** Enough for every code that we make, and little to send around. */
const SIZE = 480;

/** Reads a QR code as a camera does, from what is on the screen. */
export async function readQr(code: Locator): Promise<string> {
  // The box is there first, the pattern is drawn a moment later.
  await expect(code.locator("path")).toBeAttached();
  // Bars at the top and the bottom of the page would lie on it.
  await code.evaluate((svg) => svg.scrollIntoView({ block: "center" }));
  const png = (await code.screenshot()).toString("base64");
  const dots = await code.evaluate(
    async (_, { png, size }) => {
      const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes]));
      const context = new OffscreenCanvas(size, size).getContext("2d")!;
      context.drawImage(picture, 0, 0, size, size);
      const { data } = context.getImageData(0, 0, size, size);
      return Array.from({ length: size * size }, (_, index) =>
        data[index * 4]! < 128 ? "1" : "0",
      ).join("");
    },
    { png, size: SIZE },
  );
  const pixels = Uint8ClampedArray.from(
    [...dots].flatMap((dot) =>
      dot === "1" ? [0, 0, 0, 255] : Array(4).fill(255),
    ),
  );
  const found = jsQR(pixels, SIZE, SIZE);
  if (!found) throw new Error("There is no QR code that can be read");
  return Buffer.from(found.binaryData).toString("utf8");
}
