import { Offset, Pagy } from "@blazetrails/pagy";
import { describe, expectTypeOf, it } from "vitest";

describe("Offset", () => {
  const pagy = new Offset({ count: 103, page: 2, limit: 20 });

  it("answers its numbers", () => {
    expectTypeOf(pagy).toExtend<Pagy>();
    expectTypeOf(pagy.count).toEqualTypeOf<number | null>();
    expectTypeOf(pagy.page).toEqualTypeOf<number>();
    expectTypeOf(pagy.last).toEqualTypeOf<number>();
    expectTypeOf(pagy.offset).toEqualTypeOf<number>();
    // @ts-expect-error Ruby raises Pagy::OptionError: expected :count >= 0
    new Offset({ count: "many" });
  });
});
