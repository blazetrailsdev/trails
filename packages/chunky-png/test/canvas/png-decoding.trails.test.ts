import { describe, expect, it } from "vitest";
import { Canvas, Color, Image } from "../../lib/chunky-png.js";
import { resourceFile } from "../spec-helper.js";

describe("ChunkyPNG::Canvas::PNGDecoding (trails)", () => {
  it("round-trips every encoding preset through from_blob", () => {
    const canvas = new Canvas(
      8,
      8,
      Array.from({ length: 64 }, (_, i) => Color.rgba(i * 4, 255 - i, i % 3, i % 2 ? 255 : 128)),
    );
    for (const constraints of [{}, { interlace: true, colorMode: 6 }, "fastRgba"] as const) {
      expect(Canvas.fromBlob(canvas.toBlob(constraints)).pixels).toEqual(canvas.pixels);
    }
    const gray = new Canvas(5, 3, Color.WHITE);
    gray.setPixel(1, 1, Color.BLACK);
    expect(Canvas.fromBlob(gray.toBlob("blackAndWhite")).pixels).toEqual(gray.pixels);
  });

  it("Image.from_file reads the metadata of a resource", async () => {
    const image = (await Image.fromFile(resourceFile("text_chunk.png"))) as Image;
    expect(image).toBeInstanceOf(Image);
    expect(Object.keys(image.metadata).length).toBeGreaterThan(0);
    expect(image.width).toBeGreaterThan(0);
  });

  it("raises on an unknown interlacing method", () => {
    expect(() => Canvas.decodePngPixelstream(new Uint8Array(0), 1, 1, 6, 8, 9, null, null)).toThrow(
      "Don't know how the handle interlacing method 9!",
    );
  });
});
