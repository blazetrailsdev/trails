import { describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { RichText } from "@blazetrails/actiontext/rich-text";
import { Attachment, PurgeJob } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat";
import { ChatCableTestCase, fixture, useTestCase } from "../test-helper.ts";
import { DestroyJob } from "../../app/jobs/room/destroy-job.ts";
import { Boost } from "../../app/models/boost.ts";
import { Message } from "../../app/models/message.ts";
import { Room } from "../../app/models/room.ts";
import { Closed } from "../../app/models/rooms/closed.ts";
import { Direct } from "../../app/models/rooms/direct.ts";
import { Open } from "../../app/models/rooms/open.ts";
import { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);
const includesUser = async (room: Room, user: User) =>
  (await room.users.pluck("id")).includes(user.id);

async function searchIndexRows(message: Message): Promise<unknown> {
  return await (
    await Message.leaseConnection()
  ).selectValue(`select count(*) from message_search_index where rowid = ${message.id}`);
}

describe("RoomTest", () => {
  const t = useTestCase(ChatCableTestCase);

  it("grant membership to user", async () => {
    await (await rooms("watercooler")).memberships.grantTo(await users("kevin"));
    expect(await includesUser(await rooms("watercooler"), await users("kevin"))).toBeTruthy();
  });

  it("revoke membership from user", async () => {
    await (await rooms("watercooler")).memberships.revokeFrom(await users("david"));
    expect(await includesUser(await rooms("watercooler"), await users("david"))).toBeFalsy();
  });

  it("revise memberships", async () => {
    await (
      await rooms("watercooler")
    ).memberships.revise({ granted: [await users("kevin")], revoked: [await users("david")] });
    expect(await includesUser(await rooms("watercooler"), await users("kevin"))).toBeTruthy();
    expect(await includesUser(await rooms("watercooler"), await users("david"))).toBeFalsy();
  });

  it("create for users by giving them immediate membership", async () => {
    const room = await Closed.createFor(
      { name: "Hello!", creator: await users("david") },
      { users: [await users("kevin"), await users("david")] },
    );
    expect(await includesUser(room, await users("kevin"))).toBeTruthy();
    expect(await includesUser(room, await users("david"))).toBeTruthy();
  });

  it("type", () => {
    expect(new Open().isOpen()).toBeTruthy();
    expect(new Open().isDirect()).toBeFalsy();
    expect(new Direct().isDirect()).toBeTruthy();
    expect(new Closed().isClosed()).toBeTruthy();
  });

  it("an open room destroyed later lets no one in who joins the account before the job runs", async () => {
    const room = await rooms("pets");

    await room.destroyLater();
    const newcomer = (await User.createBang({
      name: "Newcomer",
      email_address: "newcomer@example.com",
      password: "secret123456",
    })) as User;

    expect(await newcomer.memberships.isExists({ room_id: room.id })).toBeFalsy();
    await t().performEnqueuedJobs({ only: DestroyJob });
    expect(await Room.isExists(room.id)).toBeFalsy();
  });

  it("a room destroyed later resets the connections of its former members, as revoking their memberships would", async () => {
    const room = await rooms("designers");
    const formerMembers = await room.users.toArray();
    expect(formerMembers.length > 1).toBeTruthy();

    await room.destroyLater();
    await t().performEnqueuedJobs({ only: DestroyJob });

    for (const member of formerMembers) {
      await t().assertBroadcastOn(`action_cable/${member.toGidParam()}`, {
        type: "disconnect",
        reconnect: true,
      });
    }
  });

  it("destroying one message at a time leaves nothing of the room behind", async () => {
    const room = await rooms("designers");
    const searchable = await room.messages.createBang({
      body: "Kept in the search index",
      creator: await users("david"),
    });
    await searchable.attachment.attach({
      io: new StringIO("hello"),
      filename: "hello.txt",
      content_type: "text/plain",
    });
    const messageIds = await room.messages.ids();
    expect(await Boost.where({ message_id: messageIds }).isExists()).toBeTruthy();
    expect(await searchIndexRows(searchable)).toEqual(1);

    await room.destroyOneMessageAtATime();

    expect(await Room.isExists(room.id)).toBeFalsy();
    expect(await Message.where({ id: messageIds }).toArray()).toHaveLength(0);
    expect(await Boost.where({ message_id: messageIds }).toArray()).toHaveLength(0);
    expect(
      await RichText.where({ record_type: "Message", record_id: messageIds }).toArray(),
    ).toHaveLength(0);
    expect(
      await Attachment.where({ record_type: "Message", record_id: messageIds }).toArray(),
    ).toHaveLength(0);
    await t().assertEnqueuedJobs(1, { only: PurgeJob });
    expect(await searchIndexRows(searchable)).toEqual(0);
  });

  it("each message is destroyed in its own transaction, so other writes get through in between", async () => {
    const room = await rooms("designers");
    const messages = (await room.messages.count()) as number;
    let transactions = 0;
    const countTransactions = (...args: unknown[]) => {
      if ((args.at(-1) as { sql: string }).sql.startsWith("RELEASE SAVEPOINT")) transactions += 1;
    };

    await Notifications.subscribed(countTransactions, "sql.active_record", () =>
      room.destroyOneMessageAtATime(),
    );

    expect(transactions).toEqual(messages + 1);
  });

  it("default involvement for new users", async () => {
    const room = await Closed.createFor(
      { name: "Hello!", creator: await users("david") },
      { users: [await users("kevin"), await users("david")] },
    );
    expect((await room.memberships.toArray()).every((m) => m.isInvolvedInMentions())).toBeTruthy();
  });
});
