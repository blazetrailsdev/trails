import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { ChunkyPNG, Dimension, Point } from "../lib/chunky-png.js";

describe("ChunkyPNG::Point", () => {
  const subject = new Point(1, 2);

  it("is expected to respond_to(:x)", () => {
    expect(subject).toRespondTo("x");
  });

  it("is expected to respond_to(:y)", () => {
    expect(subject).toRespondTo("y");
  });

  describe("#within_bounds?", () => {
    it("is expected to be_within_bounds(2, 3)", () => {
      expect(subject.isWithinBounds(2, 3)).toBeTruthy();
    });

    it('is expected not to be_within_bounds("1x3")', () => {
      expect(subject.isWithinBounds("1x3")).toBeFalsy();
    });

    it("is expected not to be_within_bounds(2, 2)", () => {
      expect(subject.isWithinBounds(2, 2)).toBeFalsy();
    });

    it('is expected not to be_within_bounds("[1 2]")', () => {
      expect(subject.isWithinBounds("[1 2]")).toBeFalsy();
    });
  });

  describe("#<=>", () => {
    it("should return 0 if the coordinates are identical", () => {
      expect(subject.cmp(new Point(1, 2))).toBe(0);
    });

    it("should return -1 if the y coordinate is smaller than the other one", () => {
      expect(subject.cmp(new Point(1, 3))).toBe(-1);
      expect(subject.cmp(new Point(0, 3))).toBe(-1);
      expect(subject.cmp(new Point(2, 3))).toBe(-1);
    });

    it("should return 1 if the y coordinate is larger than the other one", () => {
      expect(subject.cmp(new Point(1, 0))).toBe(1);
      expect(subject.cmp(new Point(0, 0))).toBe(1);
      expect(subject.cmp(new Point(2, 0))).toBe(1);
    });

    it("should return -1 if the x coordinate is smaller and y is the same", () => {
      expect(subject.cmp(new Point(2, 2))).toBe(-1);
    });

    it("should return 1 if the x coordinate is larger and y is the same", () => {
      expect(subject.cmp(new Point(0, 2))).toBe(1);
    });
  });
});

describe("ChunkyPNG.Point", () => {
  const subject = new Point(1, 2);

  it("should create a point from a 2-item array", () => {
    expect(ChunkyPNG.Point([1, 2])).toEqual(subject);
    expect(ChunkyPNG.Point(["1", "2"])).toEqual(subject);
  });

  it("should create a point from a hash with x and y keys", () => {
    expect(ChunkyPNG.Point({ x: 1, y: 2 })).toEqual(subject);
    expect(ChunkyPNG.Point({ x: "1", y: "2" })).toEqual(subject);
  });

  it("should create a point from a ChunkyPNG::Dimension object", () => {
    const dimension = new Dimension(1, 2);
    ChunkyPNG.Point(dimension).eql(subject);
  });

  it("should create a point from a point-like string", () => {
    [
      ChunkyPNG.Point("1,2"),
      ChunkyPNG.Point("1   2"),
      ChunkyPNG.Point("(1 , 2)"),
      ChunkyPNG.Point("{1,\t2}"),
      ChunkyPNG.Point("[1 2}"),
    ].every((point) => point.eql(subject));
  });

  it("should create a point from an object that responds to x and y", () => {
    const mockObject = new (class {
      x = 1;
      y = 2;
    })();
    expect(ChunkyPNG.Point(mockObject)).toEqual(subject);
  });

  it("should raise an exception if the input is not understood", () => {
    expect(() => ChunkyPNG.Point(new (class {})())).toThrow(ArgumentError);
    expect(() => ChunkyPNG.Point(1, 2, 3)).toThrow(ArgumentError);
  });
});
