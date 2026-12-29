import { Lograge, OrderedOptions } from "@blazetrails/lograge";
import { describe, expectTypeOf, it } from "vitest";

describe("Lograge", () => {
  it("ignores the events its test accepts", () => {
    Lograge.ignore((event) => event.payload.status === 200);
    Lograge.ignoreActions(["HealthController#show"]);
    expectTypeOf(Lograge.ignoreTests()).not.toBeAny();
    expectTypeOf(new OrderedOptions()).not.toBeAny();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'call' for an Integer
    Lograge.ignore(1);
  });
});
