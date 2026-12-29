import { Attack } from "@blazetrails/rack-attack";
import { describe, expectTypeOf, it } from "vitest";

describe("Attack", () => {
  it("throttles by the block's answer", () => {
    Attack.throttle("req/ip", { limit: 300, period: 300 }, (req) => {
      expectTypeOf(req.ip).toEqualTypeOf<string | null>();
      return req.ip;
    });
    Attack.blocklist("block 1.2.3.4", (req) => req.ip === "1.2.3.4");
    Attack.safelistIp("5.6.7.8");
  });

  it("needs a limit and a period", () => {
    // @ts-expect-error Ruby raises ArgumentError: Must pass :period option
    Attack.throttle("req/ip", { limit: 300 }, (req) => req.ip);
  });
});
