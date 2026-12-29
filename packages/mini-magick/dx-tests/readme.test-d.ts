import { MiniMagick } from "@blazetrails/mini-magick";
import { Image } from "@blazetrails/mini-magick/image";
import { describe, expectTypeOf, it } from "vitest";

describe("Image", () => {
  it("reads its info", async () => {
    const image = await Image.open("input.jpg");
    expectTypeOf(image).toEqualTypeOf<Image>();
    expectTypeOf(image.width()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(image.dimensions()).toEqualTypeOf<Promise<[number, number]>>();
    expectTypeOf(image.isValid()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(MiniMagick.cliVersion()).toEqualTypeOf<Promise<string | null>>();
  });

  it("rejects a path that is not one", () => {
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of Integer into String
    Image.open(1);
  });
});
