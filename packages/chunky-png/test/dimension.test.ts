import { ArgumentError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { ChunkyPNG, Dimension } from "../lib/chunky-png.js";

describe("ChunkyPNG::Dimension", () => {
  const subject = new Dimension(2, 3);

  describe("#area", () => {
    it("should calculate the area correctly", () => {
      expect(subject.area()).toBe(6);
    });
  });
});

describe("ChunkyPNG.Dimension", () => {
  const subject = new Dimension(1, 2);

  it("should create a dimension from a 2-item array", () => {
    expect(ChunkyPNG.Dimension([1, 2]).eql(subject)).toBe(true);
    expect(ChunkyPNG.Dimension(["1", "2"]).eql(subject)).toBe(true);
  });

  it("should create a dimension from a hash with width and height keys", () => {
    expect(ChunkyPNG.Dimension({ width: 1, height: 2 }).eql(subject)).toBe(true);
    expect(ChunkyPNG.Dimension({ width: "1", height: "2" }).eql(subject)).toBe(true);
  });

  it("should create a dimension from a point-like string", () => {
    expect(
      [
        ChunkyPNG.Dimension("1,2"),
        ChunkyPNG.Dimension("1   2"),
        ChunkyPNG.Dimension("(1 , 2)"),
        ChunkyPNG.Dimension("{1x2}"),
        ChunkyPNG.Dimension("[1\t2}"),
      ].every((point) => point.eql(subject)),
    ).toBe(true);
  });

  it("should create a dimension from an object that responds to width and height", () => {
    const mockObject = new (class {
      width = 1;
      height = 2;
    })();
    expect(ChunkyPNG.Dimension(mockObject).eql(subject)).toBe(true);
  });

  it("should raise an exception if the input is not understood", () => {
    expect(() => ChunkyPNG.Dimension(new (class {})())).toThrow(ArgumentError);
    expect(() => ChunkyPNG.Dimension(1, 2, 3)).toThrow(ArgumentError);
  });
});
