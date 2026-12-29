import { Marcel } from "@blazetrails/marcel";
import { describe, expectTypeOf, it } from "vitest";

describe("MimeType.for", () => {
  it("answers a type, application/octet-stream where it finds none", () => {
    expectTypeOf(Marcel.MimeType.for(null, { name: "a.png" })).toEqualTypeOf<string>();
    expectTypeOf(
      Marcel.MimeType.for(new Uint8Array(), { declaredType: "image/png" }),
    ).toEqualTypeOf<string>();
  });

  it("rejects an option it does not take", () => {
    // @ts-expect-error Ruby raises ArgumentError: unknown keyword: :filename
    Marcel.MimeType.for(null, { filename: "a.png" });
  });
});
