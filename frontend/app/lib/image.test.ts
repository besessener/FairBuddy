import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { measure, prepareImage } from "./image";

interface Drawing {
  size: [number, number];
  background: unknown[];
  from: number[];
  to: number[];
  type: string;
  quality: number;
}
const drawings: Drawing[] = [];
const close = vi.fn();
let bytes: number[] = [];

function givePicture(width: number, height: number) {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width, height, close })),
  );
}
const file = (size = 1000) => ({ size, name: "photo.heic" }) as File;

beforeEach(() => {
  drawings.length = 0;
  bytes = [];
  close.mockReset();
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      drawing: Drawing;
      constructor(width: number, height: number) {
        this.drawing = {
          size: [width, height],
          background: [],
          from: [],
          to: [],
          type: "",
          quality: 0,
        };
        drawings.push(this.drawing);
      }
      getContext(kind: string) {
        expect(kind).toBe("2d");
        const { drawing } = this;
        return {
          fillStyle: "",
          fillRect(...area: number[]) {
            expect(drawing.to).toEqual([]);
            drawing.background = [this.fillStyle, ...area];
          },
          drawImage(_: unknown, ...numbers: number[]) {
            drawing.from = numbers.slice(0, 4);
            drawing.to = numbers.slice(4);
          },
        };
      }
      async convertToBlob({
        type,
        quality,
      }: {
        type: string;
        quality: number;
      }) {
        Object.assign(this.drawing, { type, quality });
        return { size: bytes.shift() ?? 1000, type } as Blob;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

test("a receipt is scaled to 1600 pixels on white, turned the right way", async () => {
  givePicture(4000, 3000);
  const photo = file();
  const jpeg = await prepareImage(photo, "receipt");
  expect(jpeg.type).toBe("image/jpeg");
  expect(createImageBitmap).toHaveBeenCalledWith(photo, {
    imageOrientation: "from-image",
  });
  expect(drawings).toEqual([
    {
      size: [1600, 1200],
      background: ["#fff", 0, 0, 1600, 1200],
      from: [0, 0, 4000, 3000],
      to: [0, 0, 1600, 1200],
      type: "image/jpeg",
      quality: 0.8,
    },
  ]);
  expect(close).toHaveBeenCalledOnce();
});

test("a small picture is not blown up, and a very long one keeps a pixel", async () => {
  givePicture(300, 200);
  await prepareImage(file(), "receipt");
  givePicture(10_000, 1);
  await prepareImage(file(), "receipt");
  expect(drawings.map(({ size }) => size)).toEqual([
    [300, 200],
    [1600, 1],
  ]);
});

test("a large receipt is tried in smaller steps until it has 400 kB", async () => {
  givePicture(1600, 3200);
  bytes = [900_000, 500_000, 400_001, 390_000];
  expect((await prepareImage(file(), "receipt")).size).toBe(390_000);
  expect(drawings.map(({ size, quality }) => [...size, quality])).toEqual([
    [800, 1600, 0.8],
    [800, 1600, 0.65],
    [800, 1600, 0.5],
    [600, 1200, 0.5],
  ]);
  drawings.length = 0;
  bytes = [500_000, 400_000];
  expect((await prepareImage(file(), "receipt")).size).toBe(400_000);
  expect(drawings).toHaveLength(2);
});

test("a group picture is the square in the middle", async () => {
  givePicture(2001, 1000);
  await prepareImage(file(), "group");
  givePicture(300, 700);
  await prepareImage(file(), "group");
  expect(
    drawings.map(({ from, to, quality }) => ({ from, to, quality })),
  ).toEqual([
    { from: [500, 0, 1000, 1000], to: [0, 0, 512, 512], quality: 0.8 },
    { from: [0, 200, 300, 300], to: [0, 0, 300, 300], quality: 0.8 },
  ]);
});

test("a photo of a person is the chosen square, small enough for the storage", async () => {
  givePicture(4000, 3000);
  const chosen = { left: 100.7, top: 200, side: 1024 };
  bytes = [70_000, 65_537, 65_536];
  expect((await prepareImage(file(), "face", chosen)).size).toBe(65_536);
  expect(drawings.map(({ from }) => from)).toEqual(
    [0, 1, 2].map(() => [100, 200, 1024, 1024]),
  );
  expect(drawings.map(({ size, quality }) => [...size, quality])).toEqual([
    [256, 256, 0.85],
    [256, 256, 0.7],
    [256, 256, 0.5],
  ]);
  bytes = [70_000, 70_000, 65_537];
  await expect(prepareImage(file(), "face", chosen)).rejects.toThrow(/^size$/);
});

test("too large before or after is refused", async () => {
  givePicture(100, 100);
  await expect(prepareImage(file(25_000_001), "receipt")).rejects.toThrow(
    /^size$/,
  );
  expect(drawings).toEqual([]);
  await prepareImage(file(25_000_000), "receipt");
  bytes = [1_048_577];
  await expect(prepareImage(file(), "group")).rejects.toThrow(/^size$/);
  expect(close).toHaveBeenCalledTimes(2);
  bytes = [1_048_576];
  expect((await prepareImage(file(), "group")).size).toBe(1_048_576);
});

test("the size is known before anything is drawn", async () => {
  givePicture(4000, 3000);
  expect(await measure(file())).toEqual({ width: 4000, height: 3000 });
  expect(close).toHaveBeenCalledOnce();
  expect(drawings).toEqual([]);
});

test("what the browser cannot read is no picture", async () => {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(() =>
      Promise.reject(
        new DOMException("The source image could not be decoded."),
      ),
    ),
  );
  await expect(prepareImage(file(), "receipt")).rejects.toThrow(/^type$/);
  await expect(measure(file())).rejects.toThrow(/^type$/);
});
