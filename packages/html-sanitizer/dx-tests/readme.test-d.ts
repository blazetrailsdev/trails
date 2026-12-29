import { FullSanitizer, HTML5, SafeListSanitizer } from "@blazetrails/html-sanitizer";
import { describe, expectTypeOf, it } from "vitest";

describe("sanitizers", () => {
  it("answer a string, and nil for nil", () => {
    const full = new HTML5.FullSanitizer();
    expectTypeOf(full.sanitize("<b>Bold</b>")).toEqualTypeOf<string>();
    expectTypeOf(full.sanitize(null)).toEqualTypeOf<null>();
    const safeList = new HTML5.SafeListSanitizer();
    expectTypeOf(safeList.sanitize("<b>Bold</b>", { tags: ["b"] })).toEqualTypeOf<string>();
    void [FullSanitizer, SafeListSanitizer];
  });

  it("rejects tags that cannot be listed", () => {
    // @ts-expect-error Ruby raises ArgumentError: You should pass :tags as an Enumerable
    new HTML5.SafeListSanitizer().sanitize("<b>Bold</b>", { tags: 1 });
  });
});
