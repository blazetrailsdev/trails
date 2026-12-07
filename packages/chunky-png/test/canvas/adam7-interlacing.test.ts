import { beforeEach, describe, expect, it } from "vitest";
import { Adam7Interlacing, Canvas, Color, Image } from "../../lib/chunky-png.js";

const { adam7PassSizes, adam7MultiplierOffset, adam7MergePass, adam7ExtractPass } =
  Adam7Interlacing;

function adam7Canvas(): Canvas {
  const canvas = new Image(8, 8);
  adam7PassSizes(8, 8).forEach(([w, h], pass) => {
    adam7MergePass(pass, canvas, new Canvas(w, h, Color.rgb((pass + 1) * 10, 0, 0)));
  });
  return canvas;
}

describe("ChunkyPNG::Canvas::Adam7Interlacing", () => {
  describe("#adam7_pass_sizes", () => {
    it("should get the pass sizes for a 8x8 image correctly", () => {
      expect(adam7PassSizes(8, 8)).toEqual([
        [1, 1],
        [1, 1],
        [2, 1],
        [2, 2],
        [4, 2],
        [4, 4],
        [8, 4],
      ]);
    });

    it("should get the pass sizes for a 12x12 image correctly", () => {
      expect(adam7PassSizes(12, 12)).toEqual([
        [2, 2],
        [1, 2],
        [3, 1],
        [3, 3],
        [6, 3],
        [6, 6],
        [12, 6],
      ]);
    });

    it("should get the pass sizes for a 33x47 image correctly", () => {
      expect(adam7PassSizes(33, 47)).toEqual([
        [5, 6],
        [4, 6],
        [9, 6],
        [8, 12],
        [17, 12],
        [16, 24],
        [33, 23],
      ]);
    });

    it("should get the pass sizes for a 1x1 image correctly", () => {
      expect(adam7PassSizes(1, 1)).toEqual([
        [1, 1],
        [0, 1],
        [1, 0],
        [0, 1],
        [1, 0],
        [0, 1],
        [1, 0],
      ]);
    });

    it("should get the pass sizes for a 0x0 image correctly", () => {
      expect(adam7PassSizes(0, 0)).toEqual([
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ]);
    });

    it("should always maintain the same amount of pixels in total", () => {
      for (const [width, height] of [
        [8, 8],
        [12, 12],
        [33, 47],
        [1, 1],
        [0, 0],
      ]) {
        const passSizes = adam7PassSizes(width, height);
        expect(passSizes.reduce((sum, [w, h]) => sum + w * h, 0)).toEqual(width * height);
      }
    });
  });

  describe("#adam7_multiplier_offset", () => {
    it("should get the multiplier and offset values for pass 1 correctly", () => {
      expect(adam7MultiplierOffset(0)).toEqual([3, 0, 3, 0]);
    });

    it("should get the multiplier and offset values for pass 2 correctly", () => {
      expect(adam7MultiplierOffset(1)).toEqual([3, 4, 3, 0]);
    });

    it("should get the multiplier and offset values for pass 3 correctly", () => {
      expect(adam7MultiplierOffset(2)).toEqual([2, 0, 3, 4]);
    });

    it("should get the multiplier and offset values for pass 4 correctly", () => {
      expect(adam7MultiplierOffset(3)).toEqual([2, 2, 2, 0]);
    });

    it("should get the multiplier and offset values for pass 5 correctly", () => {
      expect(adam7MultiplierOffset(4)).toEqual([1, 0, 2, 2]);
    });

    it("should get the multiplier and offset values for pass 6 correctly", () => {
      expect(adam7MultiplierOffset(5)).toEqual([1, 1, 1, 0]);
    });

    it("should get the multiplier and offset values for pass 7 correctly", () => {
      expect(adam7MultiplierOffset(6)).toEqual([0, 0, 1, 1]);
    });
  });

  describe("#adam7_extract_pass", () => {
    let canvas: Canvas;

    beforeEach(() => {
      canvas = adam7Canvas();
    });

    for (let pass = 1; pass <= 7; pass++) {
      it(`should extract pass ${pass} correctly`, () => {
        const sm = adam7ExtractPass(pass - 1, canvas);
        expect(sm.pixels.length).toEqual(sm.width * sm.height);
        expect(new Set(sm.pixels).size).toEqual(1);
        expect(Color.r(sm.get(0, 0))).toEqual(pass * 10);
      });
    }
  });
});
