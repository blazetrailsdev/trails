import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Canvas, ChunkyPNG } from "../../lib/chunky-png.js";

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

    it("should not change the original image's dimensions", async () => {
      await expect(() => subject.resampleNearestNeighbor(1, 1)).not.toChange(() =>
        subject.dimension(),
      );
    });
  });

  describe("#resample_nearest_neighbor!", () => {
    it("should return itself", () => {
      expect(subject.resampleNearestNeighborBang(1, 1)).toBe(subject);
    });

    it("should change the original image's dimensions", async () => {
      await expect(() => subject.resampleNearestNeighborBang(1, 1)).toChange(
        () => subject.dimension(),
        { to: ChunkyPNG.Dimension("1x1") },
      );
    });
  });

  describe("#resample_bilinear", () => {
    it("should downscale from 2x2 to 1x1 correctly", () => {
      const canvas = new Canvas(2, 2, [1, 2, 3, 4]);
      expect(canvas.resampleBilinear(1, 1).eql(new Canvas(1, 1, [2]))).toBe(true);
    });

    it("should upscale from 2x2 to 4x4 correctly", () => {
      const canvas = new Canvas(2, 2, [1, 2, 3, 4]);
      expect(
        canvas
          .resampleBilinear(4, 4)
          .eql(new Canvas(4, 4, [1, 2, 1, 2, 2, 2, 2, 2, 2, 3, 3, 4, 3, 3, 4, 4])),
      ).toBe(true);
    });

    it("should not return itself", () => {
      expect(subject.resampleBilinear(1, 1)).not.toBe(subject);
    });

    it("should not change the original image's dimensions", async () => {
      await expect(() => subject.resampleBilinear(1, 1)).not.toChange(() => subject.dimension());
    });
  });

  describe("#resample_bilinear!", () => {
    it("should return itself", () => {
      expect(subject.resampleBilinearBang(1, 1)).toBe(subject);
    });

    it("should change the original image's dimensions", async () => {
      await expect(() => subject.resampleBilinearBang(1, 1)).toChange(() => subject.dimension(), {
        to: ChunkyPNG.Dimension("1x1"),
      });
    });
  });
});
