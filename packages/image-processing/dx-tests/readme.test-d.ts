import type { Builder } from "@blazetrails/image-processing";
import { Vips } from "@blazetrails/image-processing/vips";
import { describe, expectTypeOf, it } from "vitest";

describe("ImageProcessing", () => {
  it("chains operations", () => {
    const pipeline = Vips.source("photo.jpg").convert("png");
    expectTypeOf(pipeline).toEqualTypeOf<Builder>();
    pipeline.resizeToLimit(400, 400).call();
    expectTypeOf(pipeline.saver({ quality: 80 })).toEqualTypeOf<Builder>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    pipeline.convert();
  });
});
