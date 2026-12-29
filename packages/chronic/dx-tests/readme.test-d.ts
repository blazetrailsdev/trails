import { Chronic } from "@blazetrails/chronic";
import type { Span } from "@blazetrails/chronic/span";
import type { Time } from "@blazetrails/date";
import { describe, expectTypeOf, it } from "vitest";

describe("Chronic.parse", () => {
  it("answers a time, a span or nil", () => {
    expectTypeOf(Chronic.parse("tomorrow")).toEqualTypeOf<Time | Span | null>();
    expectTypeOf(Chronic.parse("tomorrow", { context: "past" })).toEqualTypeOf<
      Time | Span | null
    >();
  });

  it("rejects a text that is not a string", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    Chronic.parse();
  });
});
