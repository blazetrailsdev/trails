import { describe, expect, it } from "vitest";
import type { TestCase as ChannelTestCase } from "@blazetrails/actioncable/channel/test-case";
import { StreamsChannel } from "@blazetrails/turbo/app/channels/turbo/streams-channel.js";
import { Turbo } from "@blazetrails/turbo/turbo-trails.js";
import { ChatChannelTestCase, fixture, useTestCase } from "../test-helper.ts";
import { RoomMessagesChannel } from "../../app/channels/room-messages-channel.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

const signedStreamName = (streamables: unknown): string =>
  (StreamsChannel as unknown as { signedStreamName(s: unknown): string }).signedStreamName(
    streamables,
  );

class RoomMessagesChannelTest extends ChatChannelTestCase {
  static {
    (this as unknown as typeof ChannelTestCase).tests(RoomMessagesChannel);
  }
}

class RoomMessagesViaStockTurboChannelTest extends ChatChannelTestCase {
  static {
    (this as unknown as typeof ChannelTestCase).tests(StreamsChannel);
  }
}

type T = ChannelTestCase & ChatChannelTestCase;

describe("RoomMessagesChannelTest", () => {
  const tc = useTestCase(RoomMessagesChannelTest);
  const t = () => tc() as unknown as T;
  let room: Room;
  let signed: string;

  async function setup(): Promise<void> {
    room = await rooms("designers");
    signed = signedStreamName([room, "messages"]);
  }

  it("a member may subscribe to a room's message stream", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe({ signed_stream_name: signed });

    expect(t().subscription!.isConfirmed()).toBeTruthy();
    t().assertHasStream(Turbo.signedStreamVerifier().verified(signed) as string);
  });

  it("a user who was never a member may not subscribe", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("bender") });

    await t().subscribe({ signed_stream_name: signed });

    expect(t().subscription!.isRejected()).toBeTruthy();
  });

  it("a revoked member may not re-subscribe with a stream name harvested while a member", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe({ signed_stream_name: signed });
    expect(t().subscription!.isConfirmed(), "kevin must start out able to subscribe").toBeTruthy();

    await room.memberships.revokeFrom(await users("kevin"));

    await t().subscribe({ signed_stream_name: signed });

    expect(t().subscription!.isRejected()).toBeTruthy();
  });

  it("an unsigned stream name is rejected", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe({ signed_stream_name: Turbo.signedStreamVerifier().verified(signed) });

    expect(t().subscription!.isRejected()).toBeTruthy();
  });

  it("a missing stream name is rejected", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe();

    expect(t().subscription!.isRejected()).toBeTruthy();
  });

  it("a validly signed stream name for another room the user isn't in is rejected", async () => {
    await setup();
    t().stubConnection({ currentUser: await users("bender") });

    await t().subscribe({ signed_stream_name: signedStreamName([await rooms("hq"), "messages"]) });

    expect(t().subscription!.isRejected()).toBeTruthy();
  });
});

describe("RoomMessagesViaStockTurboChannelTest", () => {
  const tc = useTestCase(RoomMessagesViaStockTurboChannelTest);
  const t = () => tc() as unknown as T;

  it("the stock turbo channel refuses to serve a room message stream", async () => {
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe({
      signed_stream_name: signedStreamName([await rooms("designers"), "messages"]),
    });

    expect(t().subscription!.isRejected()).toBeTruthy();
  });

  it("the stock turbo channel still serves the room list stream", async () => {
    t().stubConnection({ currentUser: await users("kevin") });

    await t().subscribe({ signed_stream_name: signedStreamName(["rooms"]) });

    expect(t().subscription!.isConfirmed()).toBeTruthy();
  });
});
