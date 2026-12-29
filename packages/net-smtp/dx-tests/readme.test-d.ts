import { SMTP } from "@blazetrails/net-smtp";
import { describe, expectTypeOf, it } from "vitest";

describe("SMTP", () => {
  it("sends a message", () => {
    const smtp = new SMTP("localhost", 25, { starttls: "always" });
    expectTypeOf(smtp.address).toEqualTypeOf<string>();
    expectTypeOf(smtp.port).toEqualTypeOf<number>();
    expectTypeOf(smtp.isStarted()).toEqualTypeOf<boolean>();
    expectTypeOf(smtp.finish()).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    new SMTP();
  });
});
