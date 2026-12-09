import { describe, expect, it } from "vitest";
import type { TestCase as ChannelTestCase } from "@blazetrails/actioncable/channel/test-case";
import { assertChanges } from "@blazetrails/activesupport/testing/assertions";
import { freezeTime, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { CampfireChannelTestCase, fixture, useTestCase } from "../test-helper.ts";
import { PresenceChannel } from "../../app/channels/presence-channel.ts";
import { Closed } from "../../app/models/rooms/closed.ts";
import type { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);

class PresenceChannelTest extends CampfireChannelTestCase {
  static {
    (this as unknown as typeof ChannelTestCase).tests(PresenceChannel);
  }
}
type T = PresenceChannelTest & ChannelTestCase;

describe("PresenceChannelTest", () => {
  const tc = useTestCase(PresenceChannelTest);
  const t = () => tc() as T;

  async function setup(): Promise<void> {
    t().stubConnection({ currentUser: await users("david") });
  }

  it("subscribes", async () => {
    await setup();
    const room = (await (await users("david")).rooms.first())!;

    await t().subscribe({ room_id: room.id });

    expect(t().subscription!.isConfirmed()).toBe(true);
    t().assertHasStreamFor(room);
  });

  it("rejects subscription to a room that the user is not a member of", async () => {
    await setup();
    await t().subscribe({
      room_id: (await Closed.createBang({ name: "New Room", creator: await users("david") })).id,
    });

    expect(t().subscription!.isRejected()).toBe(true);
  });

  it("rejects subscription to non-existent room", async () => {
    await setup();
    await t().subscribe({ room_id: -1 });

    expect(t().subscription!.isRejected()).toBe(true);
  });

  it("rejects subscription without a room", async () => {
    await setup();
    await t().subscribe({ room_id: -1 });

    expect(t().subscription!.isRejected()).toBe(true);
  });

  it("subscribing marks the membership as connected", async () => {
    await setup();
    const membership = (await (await users("david")).memberships.first())!;

    await assertChanges(
      async () => (await membership.reload()).isConnected(),
      null,
      { from: false, to: true },
      async () => {
        await t().subscribe({ room_id: membership.room_id });
      },
    );
  });

  it("subscribing tells the user's other tabs when they read the room", async () => {
    await setup();
    const membership = (await (await users("david")).memberships.first())!;

    freezeTime();
    try {
      await t().assertBroadcastOn(
        `user_${(await users("david")).id}_reads`,
        { room_id: membership.room_id, at: Time.current().toF() },
        async () => {
          await t().subscribe({ room_id: membership.room_id });
        },
      );
    } finally {
      travelBack();
    }
  });

  it("unsubscribing marks the membership as disconnected", async () => {
    await setup();
    const membership = (await (await users("david")).memberships.first())!;
    await t().subscribe({ room_id: membership.room_id });

    await assertChanges(
      async () => (await membership.reload()).isConnected(),
      null,
      { from: true, to: false },
      async () => {
        await t().unsubscribe();
      },
    );
  });
});
