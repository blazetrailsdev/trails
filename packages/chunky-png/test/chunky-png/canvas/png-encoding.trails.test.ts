import { Zlib } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { Color, Image } from "../../../lib/chunky-png.js";

const idat = (blob: Uint8Array): Uint8Array => {
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const parts: number[] = [];
  for (let o = 8; o < blob.length; ) {
    const length = view.getUint32(o);
    const type = String.fromCharCode(...blob.subarray(o + 4, o + 8));
    if (type === "IDAT") parts.push(...blob.subarray(o + 8, o + 8 + length));
    o += 12 + length;
  }
  return Uint8Array.from(Zlib.Inflate.inflate(Uint8Array.from(parts)));
};

describe("ChunkyPNG::Canvas::PNGEncoding", () => {
  it("writes the signature, IHDR and the 1-bit UP-filtered scanlines chunky_png writes", () => {
    const image = new Image(2, 2, Color.WHITE);
    image.set(0, 0, Color.BLACK);
    image.set(1, 1, Color.BLACK);
    const blob = image.toBlob();

    expect(blob.subarray(0, 8)).toEqual(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
    expect(blob.subarray(8, 33)).toEqual(
      Uint8Array.of(
        0,
        0,
        0,
        13,
        73,
        72,
        68,
        82,
        0,
        0,
        0,
        2,
        0,
        0,
        0,
        2,
        1,
        0,
        0,
        0,
        0,
        90,
        205,
        48,
        137,
      ),
    );
    expect(idat(blob)).toEqual(Uint8Array.of(2, 64, 2, 64));
  });

  it("writes truecolor alpha scanlines for the fastRgba preset", () => {
    const image = new Image(2, 1, Color.rgba(255, 0, 0, 128));

    expect(idat(image.toBlob("fastRgba"))).toEqual(
      Uint8Array.of(0, 255, 0, 0, 128, 255, 0, 0, 128),
    );
  });
});
