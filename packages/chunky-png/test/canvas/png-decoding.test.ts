import { describe, expect, it } from "vitest";
import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { ChunkyPNG, PNGDecoding } from "../../lib/chunky-png.js";

const {
  decodePngStrScanline,
  decodePngExtract4bitValue,
  decodePngExtract2bitValue,
  decodePngExtract1bitValue,
} = PNGDecoding;

const decode = decodePngStrScanline.bind(ChunkyPNG.Canvas);

describe("ChunkyPNG::Canvas::PNGDecoding", () => {
  describe("#decode_png_scanline", () => {
    it("should decode a line without filtering as is", () => {
      const stream = pack(
        [ChunkyPNG.FILTER_NONE, 255, 255, 255, 255, 255, 255, 255, 255, 255],
        "C*",
      ) as Uint8Array;
      decode(stream, 0, null, 9, 3);
      expect(unpack(stream, "@1C*")).toEqual([255, 255, 255, 255, 255, 255, 255, 255, 255]);
    });

    it("should decode a line with sub filtering correctly", () => {
      let stream = pack(
        [ChunkyPNG.FILTER_SUB, 255, 255, 255, 0, 0, 0, 0, 0, 0],
        "C*",
      ) as Uint8Array;
      decode(stream, 0, null, 9, 3);
      expect(unpack(stream, "@1C*")).toEqual([255, 255, 255, 255, 255, 255, 255, 255, 255]);

      stream = pack([ChunkyPNG.FILTER_SUB, 0, 0, 0, 0, 0, 0, 0, 0, 0], "C*") as Uint8Array;
      decode(stream, 0, null, 9, 3);
      expect(unpack(stream, "@1C*")).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);

      stream = pack(
        [ChunkyPNG.FILTER_SUB, 255, 0, 45, 0, 255, 0, 112, 200, 178],
        "C*",
      ) as Uint8Array;
      decode(stream, 0, null, 9, 3);
      expect(unpack(stream, "@1C*")).toEqual([255, 0, 45, 255, 255, 45, 111, 199, 223]);
    });

    it("should decode a line with up filtering correctly", () => {
      const previous = [ChunkyPNG.FILTER_UP, 255, 255, 255, 127, 127, 127, 0, 0, 0];
      const current = [ChunkyPNG.FILTER_UP, 0, 127, 255, 0, 127, 255, 0, 127, 255];
      const stream = pack([...previous, ...current], "C*") as Uint8Array;
      decode(stream, 10, 0, 9, 3);
      expect(unpack(stream, "@11C9")).toEqual([255, 126, 254, 127, 254, 126, 0, 127, 255]);
    });

    it("should decode a line with average filtering correctly", () => {
      const previous = [
        ChunkyPNG.FILTER_AVERAGE,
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
      ];
      const current = [ChunkyPNG.FILTER_AVERAGE, 0, 0, 10, 23, 15, 13, 23, 63, 38, 60, 253, 53];
      const stream = pack([...previous, ...current], "C*") as Uint8Array;
      decode(stream, 13, 0, 12, 3);
      expect(unpack(stream, "@14C12")).toEqual([
        5, 10, 25, 45, 45, 55, 80, 125, 105, 150, 114, 165,
      ]);
    });

    it("should decode a line with paeth filtering correctly", () => {
      const previous = [ChunkyPNG.FILTER_PAETH, 10, 20, 30, 40, 50, 60, 70, 80, 80, 100, 110, 120];
      const current = [ChunkyPNG.FILTER_PAETH, 0, 0, 10, 20, 10, 0, 0, 40, 10, 20, 190, 0];
      const stream = pack([...previous, ...current], "C*") as Uint8Array;
      decode(stream, 13, 0, 12, 3);
      expect(unpack(stream, "@14C12")).toEqual([10, 20, 40, 60, 60, 60, 70, 120, 90, 120, 54, 120]);
    });
  });

  describe("#decode_png_extract_4bit_value", () => {
    it("should extract the high bits successfully", () => {
      expect(decodePngExtract4bitValue(0b10010110, 0)).toBe(0b1001);
    });

    it("should extract the low bits successfully", () => {
      expect(decodePngExtract4bitValue(0b10010110, 17)).toBe(0b0110);
    });
  });

  describe("#decode_png_extract_2bit_value", () => {
    it("should extract the first 2 bits successfully", () => {
      expect(decodePngExtract2bitValue(0b10010110, 0)).toBe(0b10);
    });

    it("should extract the second 2 bits successfully", () => {
      expect(decodePngExtract2bitValue(0b10010110, 5)).toBe(0b01);
    });

    it("should extract the third 2 bits successfully", () => {
      expect(decodePngExtract2bitValue(0b10010110, 2)).toBe(0b01);
    });

    it("should extract the low two bits successfully", () => {
      expect(decodePngExtract2bitValue(0b10010110, 7)).toBe(0b10);
    });
  });

  describe("#decode_png_extract_1bit_value", () => {
    it("should extract all separate bits correctly", () => {
      expect(decodePngExtract1bitValue(0b10010110, 0)).toBe(1);
      expect(decodePngExtract1bitValue(0b10010110, 1)).toBe(0);
      expect(decodePngExtract1bitValue(0b10010110, 2)).toBe(0);
      expect(decodePngExtract1bitValue(0b10010110, 3)).toBe(1);
      expect(decodePngExtract1bitValue(0b10010110, 4)).toBe(0);
      expect(decodePngExtract1bitValue(0b10010110, 5)).toBe(1);
      expect(decodePngExtract1bitValue(0b10010110, 6)).toBe(1);
      expect(decodePngExtract1bitValue(0b10010110, 7)).toBe(0);
    });
  });
});
