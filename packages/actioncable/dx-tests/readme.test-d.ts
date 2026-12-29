import type { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/actioncable/channel/base";
import { describe, expectTypeOf, it } from "vitest";

class ChatChannel extends Base {
  static {
    this.periodically(":ping", { every: 3 });
  }

  subscribed(): void {
    this.streamFrom("chat");
    this.streamFor({ id: 1 }, (message) => expectTypeOf(message).toEqualTypeOf<unknown>());
  }

  ping(): void {
    this.transmit({ ping: true });
  }
}

declare const channel: ChatChannel;

describe("Channel::Base", () => {
  it("reads the parameters of its subscription", () => {
    expectTypeOf(channel.params).toEqualTypeOf<HashWithIndifferentAccess<unknown>>();
    // @ts-expect-error Ruby raises ArgumentError: missing keyword: :every
    ChatChannel.periodically(":ping");
  });
});
