import { beforeEach, describe, expect, it } from "vitest";
import {
  COLOR_GRAYSCALE,
  COLOR_INDEXED,
  COLOR_TRUECOLOR,
  COLOR_TRUECOLOR_ALPHA,
  Canvas,
  Color,
  ExpectationFailed,
  FILTER_AVERAGE,
  FILTER_NONE,
  FILTER_PAETH,
  FILTER_SUB,
  FILTER_UP,
  INTERLACING_NONE,
  PNGEncoding,
} from "../../lib/chunky-png.js";

describe("ChunkyPNG::Canvas::PNGEncoding", () => {
  describe("different color modes and bit depths", () => {
    let canvas: Canvas;

    beforeEach(() => {
      canvas = new Canvas(2, 2);

      canvas.set(0, 0, Color.rgba(1, 2, 3, 4));
      canvas.set(1, 0, Color.rgba(252, 253, 254, 255));
      canvas.set(0, 1, Color.rgba(255, 254, 253, 252));
      canvas.set(1, 1, Color.rgba(4, 3, 2, 1));

      canvas.encodingPalette = canvas.palette();
      canvas.encodingPalette.toPlteChunk();
    });

    it("should encode using 8-bit RGBA mode correctly", () => {
      const stream = canvas.encodePngPixelstream(
        COLOR_TRUECOLOR_ALPHA,
        8,
        INTERLACING_NONE,
        FILTER_NONE,
      );
      expect(stream).toEqual(
        Uint8Array.of(0, 1, 2, 3, 4, 0xfc, 0xfd, 0xfe, 0xff, 0, 0xff, 0xfe, 0xfd, 0xfc, 4, 3, 2, 1),
      );
    });

    it("should encode using 8 bit RGB mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_TRUECOLOR, 8, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(
        Uint8Array.of(0, 1, 2, 3, 0xfc, 0xfd, 0xfe, 0, 0xff, 0xfe, 0xfd, 4, 3, 2),
      );
    });

    it("should encode using 1-bit grayscale mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_GRAYSCALE, 1, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x40, 0, 0x80));
    });

    it("should encode using 2-bit grayscale mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_GRAYSCALE, 2, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x30, 0, 0xc0));
    });

    it("should encode using 4-bit grayscale mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_GRAYSCALE, 4, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x0f, 0, 0xf0));
    });

    it("should encode using 8-bit grayscale mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_GRAYSCALE, 8, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x03, 0xfe, 0, 0xfd, 0x02));
    });

    it("should not encode using 1-bit indexed mode because the image has too many colors", () => {
      expect(() =>
        canvas.encodePngPixelstream(COLOR_INDEXED, 1, INTERLACING_NONE, FILTER_NONE),
      ).toThrow(ExpectationFailed);
    });

    it("should encode using 2-bit indexed mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_INDEXED, 2, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x20, 0, 0xd0));
    });

    it("should encode using 4-bit indexed mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_INDEXED, 4, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x02, 0, 0x31));
    });

    it("should encode using 8-bit indexed mode correctly", () => {
      const stream = canvas.encodePngPixelstream(COLOR_INDEXED, 8, INTERLACING_NONE, FILTER_NONE);
      expect(stream).toEqual(Uint8Array.of(0, 0x00, 0x02, 0, 0x03, 0x01));
    });
  });

  describe("different filter methods", () => {
    const canvas = new Canvas(1, 1);
    const {
      encodePngStrScanlineNone,
      encodePngStrScanlineSub,
      encodePngStrScanlineUp,
      encodePngStrScanlineAverage,
      encodePngStrScanlinePaeth,
    } = PNGEncoding;

    it("should encode a scanline without filtering correctly", () => {
      const stream = [FILTER_NONE, 0, 0, 0, 1, 1, 1, 2, 2, 2];
      encodePngStrScanlineNone.call(canvas, stream, 0, null, 9, 3);
      expect(stream).toEqual([FILTER_NONE, 0, 0, 0, 1, 1, 1, 2, 2, 2]);
    });

    it("should encode a scanline with sub filtering correctly", () => {
      const stream = [
        FILTER_NONE,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        FILTER_NONE,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
      ];

      encodePngStrScanlineSub.call(canvas, stream, 10, 0, 9, 3);
      expect(stream.slice(10, 20)).toEqual([FILTER_SUB, 255, 255, 255, 0, 0, 0, 0, 0, 0]);

      encodePngStrScanlineSub.call(canvas, stream, 0, null, 9, 3);
      expect(stream.slice(0, 10)).toEqual([FILTER_SUB, 255, 255, 255, 0, 0, 0, 0, 0, 0]);
    });

    it("should encode a scanline with up filtering correctly", () => {
      const stream = [
        FILTER_NONE,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        FILTER_NONE,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
        255,
      ];

      encodePngStrScanlineUp.call(canvas, stream, 10, 0, 9, 3);
      expect(stream.slice(10, 20)).toEqual([FILTER_UP, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

      encodePngStrScanlineUp.call(canvas, stream, 0, null, 9, 3);
      expect(stream.slice(0, 10)).toEqual([FILTER_UP, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
    });

    it("should encode a scanline with average filtering correctly", () => {
      const stream = [
        FILTER_NONE,
        10,
        20,
        30,
        40,
        50,
        60,
        70,
        80,
        80,
        100,
        110,
        120,
        FILTER_NONE,
        5,
        10,
        25,
        45,
        45,
        55,
        80,
        125,
        105,
        150,
        114,
        165,
      ];

      encodePngStrScanlineAverage.call(canvas, stream, 13, 0, 12, 3);
      expect(stream.slice(13, 26)).toEqual([
        FILTER_AVERAGE,
        0,
        0,
        10,
        23,
        15,
        13,
        23,
        63,
        38,
        60,
        253,
        53,
      ]);

      encodePngStrScanlineAverage.call(canvas, stream, 0, null, 12, 3);
      expect(stream.slice(0, 13)).toEqual([
        FILTER_AVERAGE,
        10,
        20,
        30,
        35,
        40,
        45,
        50,
        55,
        50,
        65,
        70,
        80,
      ]);
    });

    it("should encode a scanline with paeth filtering correctly", () => {
      const stream = [
        FILTER_NONE,
        10,
        20,
        30,
        40,
        50,
        60,
        70,
        80,
        80,
        100,
        110,
        120,
        FILTER_NONE,
        10,
        20,
        40,
        60,
        60,
        60,
        70,
        120,
        90,
        120,
        54,
        120,
      ];

      encodePngStrScanlinePaeth.call(canvas, stream, 13, 0, 12, 3);
      expect(stream.slice(13, 26)).toEqual([
        FILTER_PAETH,
        0,
        0,
        10,
        20,
        10,
        0,
        0,
        40,
        10,
        20,
        190,
        0,
      ]);

      encodePngStrScanlinePaeth.call(canvas, stream, 0, null, 12, 3);
      expect(stream.slice(0, 13)).toEqual([
        FILTER_PAETH,
        10,
        20,
        30,
        30,
        30,
        30,
        30,
        30,
        20,
        30,
        30,
        40,
      ]);
    });
  });
});
