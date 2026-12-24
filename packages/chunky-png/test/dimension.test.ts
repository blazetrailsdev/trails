import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { ChunkyPNG, Dimension } from "../lib/chunky-png.js";

describe("ChunkyPNG::Dimension", () => {
  const subject = new Dimension(2, 3);

  it("is expected to respond_to(:width)", () => {
    expect(subject).toRespondTo("width");
  });

  it("is expected to respond_to(:height)", () => {
    expect(subject).toRespondTo("height");
  });

  describe("#area", () => {
    it("should calculate the area correctly", () => {
      expect(subject.area()).toBe(6);
    });
  });
});

describe("ChunkyPNG.Dimension", () => {
  const subject = new Dimension(1, 2);

  it("should create a dimension from a 2-item array", () => {
    expect(ChunkyPNG.Dimension([1, 2])).toEqual(subject);
    expect(ChunkyPNG.Dimension(["1", "2"])).toEqual(subject);
  });

  it("should create a dimension from a hash with width and height keys", () => {
    expect(ChunkyPNG.Dimension({ width: 1, height: 2 })).toEqual(subject);
    expect(ChunkyPNG.Dimension({ width: "1", height: "2" })).toEqual(subject);
  });

  it("should create a dimension from a point-like string", () => {
    [
      ChunkyPNG.Dimension("1,2"),
      ChunkyPNG.Dimension("1   2"),
      ChunkyPNG.Dimension("(1 , 2)"),
      ChunkyPNG.Dimension("{1x2}"),
      ChunkyPNG.Dimension("[1\t2}"),
    ].every((point) => point.eql(subject));
  });

  it("should create a dimension from an object that responds to width and height", () => {
    const mockObject = new (class {
      width = 1;
      height = 2;
    })();
    expect(ChunkyPNG.Dimension(mockObject)).toEqual(subject);
  });

  it("should raise an exception if the input is not understood", () => {
    expect(() => ChunkyPNG.Dimension(new (class {})())).toThrow(ArgumentError);
    expect(() => ChunkyPNG.Dimension(1, 2, 3)).toThrow(ArgumentError);
  });
});
