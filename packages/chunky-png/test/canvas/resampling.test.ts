import { beforeEach, describe, expect, it } from "vitest";
import { Canvas } from "../../lib/chunky-png.js";

describe("ChunkyPNG::Canvas::Resampling", () => {
  let subject: Canvas;

  beforeEach(() => {
    subject = new Canvas(40, 40);
  });

  describe("#resample_nearest_neighbor", () => {
    it("should downscale from 2x2 to 1x1 correctly", () => {
      const canvas = new Canvas(2, 2, [1, 2, 3, 4]);
      expect(canvas.resampleNearestNeighbor(1, 1).eql(new Canvas(1, 1, [4]))).toBe(true);
    });

    it("should upscale from 2x2 to 4x4 correctly", () => {
      const canvas = new Canvas(2, 2, [1, 2, 3, 4]);
      expect(
        canvas
          .resampleNearestNeighbor(4, 4)
          .eql(new Canvas(4, 4, [1, 1, 2, 2, 1, 1, 2, 2, 3, 3, 4, 4, 3, 3, 4, 4])),
      ).toBe(true);
    });

    it("should not return itself", () => {
      expect(subject.resampleNearestNeighbor(1, 1)).not.toBe(subject);
    });
  });

  describe("#resample_nearest_neighbor!", () => {
    it("should return itself", () => {
      expect(subject.resampleNearestNeighborBang(1, 1)).toBe(subject);
    });
  });
});
