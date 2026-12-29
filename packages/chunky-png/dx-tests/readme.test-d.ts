import { ChunkyPNG, type Image } from "@blazetrails/chunky-png";
import { describe, expectTypeOf, it } from "vitest";

describe("Image", () => {
  const png = new ChunkyPNG.Image(16, 16, ChunkyPNG.Color("black @ 0.5"));

  it("holds integer pixels", () => {
    expectTypeOf(png).toEqualTypeOf<Image>();
    expectTypeOf(png.get(1, 1)).toEqualTypeOf<number>();
    expectTypeOf(png.width).toEqualTypeOf<number>();
    expectTypeOf(png.toBlob()).toEqualTypeOf<Uint8Array>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 2..4)
    new ChunkyPNG.Image(16);
  });
});
