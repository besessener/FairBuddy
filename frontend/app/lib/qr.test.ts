import jsQR from "jsqr";
import { afterEach, describe, expect, test, vi } from "vitest";
import { epcPayload } from "./payments/bank";
import { paypalUrl } from "./payments/paypal";
import { encodeQr, qrPng } from "./qr";

const SCALE = 4;

/** Black rectangles on white, as a browser would show them. */
function picture(side: number) {
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  const pixels = new Uint32Array(data.buffer);
  return {
    data,
    fill(
      left: number,
      top: number,
      width: number,
      height: number,
      value: number,
    ) {
      for (let y = top; y < top + height; y++)
        pixels.fill(
          0xff000000 + value * 0x010101,
          y * side + left,
          y * side + left + width,
        );
    },
  };
}

function read(data: Uint8ClampedArray, side: number) {
  const code = jsQR(data, side, side, { inversionAttempts: "dontInvert" });
  return (
    code && {
      version: code.version,
      text: new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(code.binaryData),
      ),
    }
  );
}

/** Draws the path of `M x y h width v1 h-width z` steps with a quiet zone of 4 modules. */
async function scan(data: string | Uint8Array<ArrayBuffer>) {
  const { size, path } = await encodeQr(data);
  const side = (size + 8) * SCALE;
  const canvas = picture(side);
  const steps = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
  expect(steps.map(([step]) => step).join("")).toBe(path);
  for (const [, x, y, width, back] of steps) {
    expect(back).toBe(width);
    canvas.fill(
      (Number(x) + 4) * SCALE,
      (Number(y) + 4) * SCALE,
      Number(width) * SCALE,
      SCALE,
      0,
    );
  }
  return { size, ...read(canvas.data, side) };
}

const iban = "DE89370400440532013000";
const lisbon = epcPayload(
  { name: "Ada Example", iban, bic: null },
  1250,
  "Lisbon trip",
);
const cologne = epcPayload(
  { name: "Zoë Müller", iban, bic: "COBADEFFXXX" },
  1,
  "Köln & Düsseldorf 🎉",
);
const longest = epcPayload(
  {
    name: "ß".repeat(70),
    iban: "MT84MALT011000012345MTLCAST001S",
    bic: "MALTMTMTXXX",
  },
  99_999_999_999,
  "x".repeat(200),
);

describe("encodeQr", () => {
  test("a PayPal link reads back", async () => {
    const url = paypalUrl("AdaExample", 1250, "EUR") ?? "";
    expect(await scan(url)).toEqual({
      size: 29,
      version: 3,
      text: "https://paypal.me/AdaExample/12.50EUR",
    });
  });

  test.each([
    ["plain", lisbon, 5, 37],
    ["with umlauts", cologne, 6, 41],
    ["with 331 bytes", longest, 13, 69],
  ])(
    "a bank code %s reads back byte by byte",
    async (_, payload, version, size) => {
      const text = new TextDecoder().decode(payload ?? undefined);
      expect(await scan(payload ?? "")).toEqual({ size, version, text });
    },
  );

  test("text with umlauts is written in UTF-8", async () => {
    const text = "https://example.com/join/#Grüße-aus-Köln";
    expect((await scan(text)).text).toBe(text);
  });

  test("has error correction level M", async () => {
    // Level and mask sit beside the top left corner, combined with a fixed pattern.
    const { path } = await encodeQr("https://example.com/");
    const dark = new Set(
      [...path.matchAll(/M(\d+) (\d+)h(\d+)/g)].flatMap(([, x, y, width]) =>
        Array.from(
          { length: Number(width) },
          (_, step) => `${Number(x) + step},${y}`,
        ),
      ),
    );
    const level =
      (Number(dark.has("0,8")) * 2 + Number(dark.has("1,8"))) ^ 0b10;
    expect(level).toBe(0b00);
  });

  test("refuses more than a bank code can hold", async () => {
    await expect(encodeQr("x".repeat(332))).rejects.toThrow();
  });
});

describe("qrPng", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("draws the same code with 12 pixels per module and a quiet zone", async () => {
    const drawn: {
      side: number;
      canvas: ReturnType<typeof picture>;
      type?: string;
    }[] = [];
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        private readonly canvas;
        constructor(
          private readonly width: number,
          height: number,
        ) {
          expect(height).toBe(width);
          this.canvas = picture(width);
          this.canvas.fill(0, 0, width, width, 128);
        }
        getContext(kind: string) {
          expect(kind).toBe("2d");
          const { canvas } = this;
          return {
            fillStyle: "",
            fillRect(x: number, y: number, width: number, height: number) {
              canvas.fill(
                x,
                y,
                width,
                height,
                { "#fff": 255, "#000": 0 }[this.fillStyle] ?? 128,
              );
            },
          };
        }
        async convertToBlob({ type }: { type: string }) {
          drawn.push({ side: this.width, canvas: this.canvas, type });
          return new Blob(["png"], { type });
        }
      },
    );
    const blob = await qrPng(cologne ?? "");
    expect(blob.type).toBe("image/png");
    const [{ side, canvas }] = drawn as [(typeof drawn)[0]];
    expect(side).toBe((41 + 8) * 12);
    expect(read(canvas.data, side)?.text).toBe(
      new TextDecoder().decode(cologne ?? undefined),
    );
    expect(
      [...canvas.data.subarray(0, side * 4 * 48)].every(
        (value) => value === 255,
      ),
    ).toBe(true);
  });
});
