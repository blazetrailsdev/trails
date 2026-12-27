import { ActionCable } from "@blazetrails/actioncable";
import { HashWithIndifferentAccess, include } from "@blazetrails/activesupport";
import { describe, expect, it, vi } from "vitest";
import { LiveStream } from "../../lib/index.js";
import { LiveChannel } from "../../lib/app/channels/inertia-rails/live-channel.js";
import "../test-helper.js";

describe("InertiaRails::LiveChannel", () => {
  const channelClass = class extends ActionCable.Channel.Base {
    static {
      include(this, LiveChannel);
    }
  };

  it("provides the subscription behavior as a mixin", () => {
    expect(LiveChannel).toBeTypeOf("object");
  });

  async function subscribe(stream: string) {
    const connection = { identifiers: [] };
    const channel = new channelClass(
      connection as never,
      "id",
      new HashWithIndifferentAccess({ stream }),
    );
    vi.spyOn(channel, "streamFrom").mockResolvedValue(undefined);
    vi.spyOn(channel, "reject").mockReturnValue(true);
    await channel["subscribed"]();
    return channel;
  }

  it("streams from the name a signed stream carries", async () => {
    const channel = await subscribe(LiveStream.signed("inertia:feed"));

    expect(channel.streamFrom).toHaveBeenCalledWith("inertia:feed");
    expect(channel["reject"]).not.toHaveBeenCalled();
  });

  it("rejects a stream it did not sign", async () => {
    const channel = await subscribe("inertia:feed");

    expect(channel["reject"]).toHaveBeenCalled();
    expect(channel.streamFrom).not.toHaveBeenCalled();
  });
});
