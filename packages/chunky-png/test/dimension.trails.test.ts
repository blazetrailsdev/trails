import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { ChunkyPNG, Dimension, Point } from "../lib/chunky-png.js";

describe("ChunkyPNG::Dimension and ChunkyPNG::Point as callable classes", () => {
  it("answers one class whether it is called or constructed", () => {
    const built = new Dimension(1, 2);
    const made = ChunkyPNG.Dimension("1x2");
    expect(made).toBeInstanceOf(Dimension);
    expect(built.constructor).toBe(Dimension);
    expect(rbObjClass(made)).toBe(ChunkyPNG.Dimension);
    expect(ChunkyPNG.Point(built)).toBeInstanceOf(Point);
  });

  it("names the class by its Ruby path", () => {
    expect(rbModName(rbObjClass(new Dimension(1, 2)))).toBe("ChunkyPNG::Dimension");
    expect(rbModName(rbObjClass(new Point(1, 2)))).toBe("ChunkyPNG::Point");
  });

  it("orders dimensions by area and hashes equal ones alike", () => {
    expect(new Dimension(2, 3).cmp(new Dimension(1, 2))).toBe(-1);
    expect(new Dimension(2, 3).hash()).toBe(new Dimension(2, 3).hash());
    expect(new Dimension(2, 3).toAry()).toEqual([2, 3]);
    expect(new Dimension(2, 3).isInclude(1, 2)).toBe(true);
    expect(new Dimension(2, 3).isInclude(2, 2)).toBe(false);
    expect(new Dimension(1, 2).eql({ width: 1, height: 2 })).toBe(false);
    expect(() => new Point(1, 2).eql({ x: 1, y: 2 } as unknown as Point)).toThrow(NoMethodError);
  });
});
