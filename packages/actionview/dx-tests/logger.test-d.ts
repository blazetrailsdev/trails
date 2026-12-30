import { describe, expectTypeOf, it } from "vitest";
import { Base } from "@blazetrails/actionview";
import { BroadcastLogger, Logger } from "@blazetrails/activesupport";

describe("ActionView::Base.logger", () => {
  it("holds what Trails.logger holds", () => {
    expectTypeOf(Base.logger).toEqualTypeOf<Logger | BroadcastLogger | null>();
    Base.logger = new BroadcastLogger(new Logger(null));
    Base.logger = null;
    // @ts-expect-error a string is not a logger
    Base.logger = "log";
  });
});
