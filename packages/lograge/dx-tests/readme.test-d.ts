import { Lograge, OrderedOptions } from "@blazetrails/lograge";
import { describe, expectTypeOf, it } from "vitest";

describe("Lograge", () => {
  it("ignores the events its test accepts", () => {
    Lograge.ignore((event) => event.payload.status === 200);
    Lograge.ignoreActions(["HealthController#show"]);
    expectTypeOf(Lograge.ignoreTests()).toEqualTypeOf<
      NonNullable<Parameters<typeof Lograge.ignore>[0]>[]
    >();
    expectTypeOf(new OrderedOptions()).toEqualTypeOf<OrderedOptions>();
    // @ts-expect-error Lograge.ignore? raises NoMethodError in Ruby: undefined method 'call' for an Integer
    Lograge.ignore(1);
  });
});

describe("customPayload", () => {
  it("types the controller", () => {
    const config = new OrderedOptions();
    config.customPayload((controller) => ({ host: controller.request.host }));
    config.customPayload((controller: { currentUserId(): string }) => controller.currentUserId());
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'hostName' for a Request
    config.customPayload((controller) => controller.request.hostName);
  });
});
