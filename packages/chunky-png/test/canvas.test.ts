import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Canvas, ChunkyPNG, Color, OutOfBounds } from "../lib/chunky-png.js";

function operationsCanvas(): Canvas {
  const canvas = new Canvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) canvas.set(x, y, ((x << 28) | (y << 20) | 0xffff) >>> 0);
  }
  return canvas;
}

describe("ChunkyPNG::Canvas", () => {
  let subject: Canvas;

  beforeEach(() => {
    subject = new Canvas(1, 1, Color.WHITE);
  });

  it("is expected to respond_to(:width)", () => {
    expect(subject).toRespondTo("width");
  });

  it("is expected to respond_to(:height)", () => {
    expect(subject).toRespondTo("height");
  });

  it("is expected to respond_to(:pixels)", () => {
    expect(subject).toRespondTo("pixels");
  });

  describe("#initialize", () => {
    it("should accept a single color value as background color", () => {
      const canvas = new Canvas(2, 2, "red @ 0.8");
      expect(canvas.get(1, 0)).toEqual(Color.parse("red @ 0.8"));
    });

    it("should raise an error if the color value is not understood", () => {
      expect(() => new Canvas(2, 2, "nonsense")).toThrow(ArgumentError);
    });

    it("should accept an array as initial pixel values", () => {
      const canvas = new Canvas(2, 2, [1, 2, 3, 4]);
      expect(canvas.get(0, 0)).toEqual(1);
      expect(canvas.get(1, 0)).toEqual(2);
      expect(canvas.get(0, 1)).toEqual(3);
      expect(canvas.get(1, 1)).toEqual(4);
    });

    it("should raise an ArgumentError if the initial array does not have the correct number of elements", () => {
      expect(() => new Canvas(2, 2, [1, 2, 3])).toThrow(ArgumentError);
      expect(() => new Canvas(2, 2, [1, 2, 3, 4, 5])).toThrow(ArgumentError);
    });

    it("should use a transparent background by default", () => {
      const canvas = new Canvas(1, 1);
      expect(canvas.get(0, 0)).toEqual(Color.TRANSPARENT);
    });
  });

  describe("#dimension", () => {
    it("should return the dimensions as a Dimension instance", () => {
      expect(subject.dimension()).toEqual(ChunkyPNG.Dimension("1x1"));
    });
  });

  describe("#area", () => {
    it("should return the dimensions as two-item array", () => {
      expect(subject.area()).toBe(ChunkyPNG.Dimension("1x1").area());
    });
  });

  describe("#include?", () => {
    it("should accept strings, arrays, hashes and points as well", () => {
      expect(subject).toInclude("0, 0");
      expect(subject).not.toInclude("0, 1");
      expect(subject).toInclude([0, 0]);
      expect(subject).not.toInclude([0, 1]);
      expect(subject).toInclude({ y: 0, x: 0 });
      expect(subject).not.toInclude({ y: 1, x: 0 });
      expect(subject).toInclude(new ChunkyPNG.Point(0, 0));
      expect(subject).not.toInclude(new ChunkyPNG.Point(0, 1));
    });

    it("should return true if the coordinates are within bounds, false otherwise", () => {
      expect(subject.isIncludeXy(0, 0)).toEqual(true);
      expect(subject.isIncludeXy(-1, 0)).toEqual(false);
      expect(subject.isIncludeXy(1, 0)).toEqual(false);
      expect(subject.isIncludeXy(0, -1)).toEqual(false);
      expect(subject.isIncludeXy(0, 1)).toEqual(false);
      expect(subject.isIncludeXy(-1, -1)).toEqual(false);
      expect(subject.isIncludeXy(-1, 1)).toEqual(false);
      expect(subject.isIncludeXy(1, -1)).toEqual(false);
      expect(subject.isIncludeXy(1, 1)).toEqual(false);
    });
  });

  describe("#include_x?", () => {
    it("should return true if the x-coordinate is within bounds, false otherwise", () => {
      expect(subject.isIncludeX(0)).toEqual(true);
      expect(subject.isIncludeX(-1)).toEqual(false);
      expect(subject.isIncludeX(1)).toEqual(false);
    });
  });

  describe("#include_y?", () => {
    it("should return true if the y-coordinate is within bounds, false otherwise", () => {
      expect(subject.isIncludeY(0)).toEqual(true);
      expect(subject.isIncludeY(-1)).toEqual(false);
      expect(subject.isIncludeY(1)).toEqual(false);
    });
  });

  describe("#assert_xy!", () => {
    it("should not raise an exception if the coordinates are within bounds", () => {
      const includeXy = vi.spyOn(subject, "isIncludeXy").mockReturnValue(true);
      expect(() => subject.assertXyBang(0, 0)).not.toThrow();
      expect(includeXy).toHaveBeenCalledWith(0, 0);
    });

    it("should raise an exception if the coordinates are out of bounds bounds", () => {
      const includeXy = vi.spyOn(subject, "isIncludeXy").mockReturnValue(false);
      expect(() => subject.assertXyBang(0, -1)).toThrow(OutOfBounds);
      expect(includeXy).toHaveBeenCalledWith(0, -1);
    });
  });

  describe("#assert_x!", () => {
    it("should not raise an exception if the x-coordinate is within bounds", () => {
      const includeX = vi.spyOn(subject, "isIncludeX").mockReturnValue(true);
      expect(() => subject.assertXBang(0)).not.toThrow();
      expect(includeX).toHaveBeenCalledWith(0);
    });

    it("should raise an exception if the x-coordinate is out of bounds bounds", () => {
      const includeY = vi.spyOn(subject, "isIncludeY").mockReturnValue(false);
      expect(() => subject.assertYBang(-1)).toThrow(OutOfBounds);
      expect(includeY).toHaveBeenCalledWith(-1);
    });
  });

  describe("#[]", () => {
    it("should return the pixel value if the coordinates are within bounds", () => {
      expect(subject.get(0, 0)).toEqual(Color.WHITE);
    });

    it("should assert the coordinates to be within bounds", () => {
      const assertXy = vi.spyOn(subject, "assertXyBang");
      subject.get(0, 0);
      expect(assertXy).toHaveBeenCalledWith(0, 0);
    });
  });

  describe("#get_pixel", () => {
    it("should return the pixel value if the coordinates are within bounds", () => {
      expect(subject.getPixel(0, 0)).toEqual(Color.WHITE);
    });

    it("should not assert nor check the coordinates", () => {
      const assertXy = vi.spyOn(subject, "assertXyBang");
      const includeXy = vi.spyOn(subject, "isIncludeXy");
      subject.getPixel(0, 0);
      expect(assertXy).not.toHaveBeenCalled();
      expect(includeXy).not.toHaveBeenCalled();
    });
  });

  describe("#[]=", () => {
    it("should change the pixel's color value", () => {
      const from = subject.get(0, 0);
      subject.set(0, 0, Color.BLACK);
      expect([from, subject.get(0, 0)]).toEqual([Color.WHITE, Color.BLACK]);
    });

    it("should assert the bounds of the image", () => {
      const assertXy = vi.spyOn(subject, "assertXyBang");
      subject.set(0, 0, Color.BLACK);
      expect(assertXy).toHaveBeenCalledWith(0, 0);
    });
  });

  describe("set_pixel", () => {
    it("should change the pixel's color value", () => {
      const from = subject.get(0, 0);
      subject.setPixel(0, 0, Color.BLACK);
      expect([from, subject.get(0, 0)]).toEqual([Color.WHITE, Color.BLACK]);
    });

    it("should not assert or check the bounds of the image", () => {
      const assertXy = vi.spyOn(subject, "assertXyBang");
      const includeXy = vi.spyOn(subject, "isIncludeXy");
      subject.setPixel(0, 0, Color.BLACK);
      expect(assertXy).not.toHaveBeenCalled();
      expect(includeXy).not.toHaveBeenCalled();
    });
  });

  describe("#set_pixel_if_within_bounds", () => {
    it("should change the pixel's color value", () => {
      const from = subject.get(0, 0);
      subject.setPixelIfWithinBounds(0, 0, Color.BLACK);
      expect([from, subject.get(0, 0)]).toEqual([Color.WHITE, Color.BLACK]);
    });

    it("should not assert, but only check the coordinates", () => {
      const assertXy = vi.spyOn(subject, "assertXyBang");
      const includeXy = vi.spyOn(subject, "isIncludeXy");
      subject.setPixelIfWithinBounds(0, 0, Color.BLACK);
      expect(assertXy).not.toHaveBeenCalled();
      expect(includeXy).toHaveBeenCalledWith(0, 0);
    });

    it("should do nothing if the coordinates are out of bounds", () => {
      expect(subject.setPixelIfWithinBounds(-1, 1, Color.BLACK)).toBeNull();
      expect(subject.get(0, 0)).toEqual(Color.WHITE);
    });
  });

  describe("#row", () => {
    let canvas: Canvas;

    beforeEach(() => {
      canvas = operationsCanvas();
    });

    it("should give an out of bounds exception when y-coordinate is out of bounds", () => {
      expect(() => canvas.row(-1)).toThrow(OutOfBounds);
      expect(() => canvas.row(16)).toThrow(OutOfBounds);
    });

    it("should return the correct pixels", () => {
      const data = canvas.row(0);
      expect(data.length).toEqual(canvas.width);
      expect(data).toEqual([
        65535, 268500991, 536936447, 805371903, 1073807359, 1342242815, 1610678271, 1879113727,
        2147549183, 2415984639, 2684420095, 2952855551, 3221291007, 3489726463, 3758161919,
        4026597375,
      ]);
    });
  });

  describe("#column", () => {
    let canvas: Canvas;

    beforeEach(() => {
      canvas = operationsCanvas();
    });

    it("should give an out of bounds exception when x-coordinate is out of bounds", () => {
      expect(() => canvas.column(-1)).toThrow(OutOfBounds);
      expect(() => canvas.column(16)).toThrow(OutOfBounds);
    });

    it("should return the correct pixels", () => {
      const data = canvas.column(0);
      expect(data.length).toEqual(canvas.height);
      expect(data).toEqual([
        65535, 1114111, 2162687, 3211263, 4259839, 5308415, 6356991, 7405567, 8454143, 9502719,
        10551295, 11599871, 12648447, 13697023, 14745599, 15794175,
      ]);
    });
  });

  describe("#replace_canvas", () => {
    it("should change the dimension of the canvas", async () => {
      await expect(() => subject.replaceCanvasBang(2, 2, [1, 2, 3, 4])).toChange(
        () => subject.dimension(),
        { from: ChunkyPNG.Dimension("1x1"), to: ChunkyPNG.Dimension("2x2") },
      );
    });

    it("should change the pixel array", () => {
      const from = subject.pixels;
      subject.replaceCanvasBang(2, 2, [1, 2, 3, 4]);
      expect([from, subject.pixels]).toEqual([[ChunkyPNG.Color("white")], [1, 2, 3, 4]]);
    });

    it("should return itself", () => {
      expect(subject.replaceCanvasBang(2, 2, [1, 2, 3, 4])).toBe(subject);
    });
  });

  describe("#inspect", () => {
    it("should give a string description of the canvas", () => {
      expect(subject.inspect()).toEqual("<ChunkyPNG::Canvas 1x1 [\n\t[#ffffffff]\n]>");
    });
  });
});
