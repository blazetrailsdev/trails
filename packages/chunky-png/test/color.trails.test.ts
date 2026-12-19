import { describe, expect, it } from "vitest";
import { Color } from "../lib/chunky-png.js";

describe("ChunkyPNG::Color (trails)", () => {
  it("reads rgb and rgba colors from a byte stream at an offset", () => {
    const stream = new Uint8Array([0, 0x0a, 0x64, 0x96, 0x64]);
    expect(Color.fromRgbStream(stream, 1)).toBe(0x0a6496ff);
    expect(Color.fromRgbaStream(stream, 1)).toBe(0x0a649664);
  });

  it("aliases from_hsb, to_hsb and compose", () => {
    expect(Color.fromHsb).toBe(Color.fromHsv);
    expect(Color.toHsb).toBe(Color.toHsv);
    expect(Color.compose).toBe(Color.composeQuick);
  });

  it("multiplies 8-bit values", () => {
    expect(Color.int8Mult(255, 255)).toBe(255);
    expect(Color.int8Mult(128, 255)).toBe(128);
    expect(Color.int8Mult(0, 200)).toBe(0);
  });

  it("interpolates between two colors", () => {
    expect(Color.interpolateQuick(0xffffffff, 0x000000ff, 255)).toBe(0xffffffff);
    expect(Color.interpolateQuick(0xffffffff, 0x000000ff, 0)).toBe(0x000000ff);
    expect(Color.interpolateQuick(0xffffffff, 0x000000ff, 128)).toBe(0x808080ff);
  });

  it("fades a color's alpha channel", () => {
    expect(Color.fade(0x0a6496ff, 128)).toBe(0x0a649680);
  });

  it("decomposes a composed color back to its mask color with alpha", () => {
    expect(Color.decomposeAlphaComponents(0x9fc2d6ff, 0x0a6496ff, 0xffffffff)).toEqual([
      100, 100, 100,
    ]);
    expect(Color.isAlphaDecomposable(0x9fc2d6ff, 0x0a6496ff, 0xffffffff)).toBe(true);
    expect(Color.decomposeColor(0x9fc2d6ff, 0x0a6496ff, 0xffffffff)).toBe(0x0a649664);
    expect(Color.decomposeColor(0x9fc2d6ff, 0x0a6496ff, 0x000000ff, 0)).toBe(0x0a649600);
  });

  it("converts cylindrical hue/chroma to cubic rgb", () => {
    expect(Color.cylindricalToCubic(120, 1, 1, 1)).toEqual([0, 1, 0]);
    expect(Color.hueAndChroma(0xff0000ff)).toEqual([0, 1, 1, 0]);
  });
});
