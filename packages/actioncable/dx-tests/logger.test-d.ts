import { describe, expectTypeOf, it } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import type { Base } from "@blazetrails/actioncable/server/base";
import { BroadcastLogger, Logger } from "@blazetrails/activesupport";

declare const server: Base;

describe("ActionCable::Server::Configuration#logger", () => {
  it("holds what Trails.logger holds", () => {
    void ActionCable;
    expectTypeOf(server.config.logger).toEqualTypeOf<Logger | BroadcastLogger | null>();
    expectTypeOf(server.logger).toEqualTypeOf<Logger | BroadcastLogger | null>();
    server.config.logger = new BroadcastLogger(new Logger(null));
    // @ts-expect-error a string is not a logger
    server.config.logger = "log";
  });
});
