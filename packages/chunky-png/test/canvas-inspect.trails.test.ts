import { describe, expect, it } from "vitest";
import { Canvas } from "../lib/canvas.js";
import "../lib/chunky-png.js";

describe("ChunkyPNG::Canvas#inspect (trails)", () => {
  it("lists each row's pixels as hex", () => {
    const canvas = new Canvas(2, 1, 0xff0000ff);
    expect(canvas.inspect()).toEqual("<ChunkyPNG::Canvas 2x1 [\n\t[#ff0000ff #ff0000ff]\n]>");
  });
});
