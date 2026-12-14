import { describe, expect, it } from "vitest";
import { assertNoQueriesMatch } from "@blazetrails/activerecord/testing/query-assertions";
import { sole } from "@blazetrails/activesupport/core-ext/enumerable";
import { Notifications } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { fixture, fixtureFileUpload, useTestCase } from "../../test-helper.ts";
import { Message } from "../../../app/models/message.ts";
import { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const messages = (label: string) => fixture<Message>("messages", label);
const ids = (records: { id: unknown }[]) => records.map((r) => r.id);
const search = async (query: string) =>
  ids(await (await rooms("designers")).messages.search(query).toArray());

describe("Message::SearchableTest", () => {
  useTestCase();

  it("message body is indexed and searchable", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      body: "My hovercraft is full of eels",
      client_message_id: "earth",
      creator: await users("david"),
    });
    expect(await search("eel")).toEqual([message.id]);

    await message.updateBang({ body: "My hovercraft is full of sharks" });
    expect(await search("sharks")).toEqual([message.id]);

    await message.destroyBang();
    expect(await search("sharks")).toEqual([]);
  });

  it("boosting a message leaves the search index alone, whether or not its body is loaded", async () => {
    const attachmentMessage = await (
      await rooms("designers")
    ).messages.createBang({
      attachment: fixtureFileUpload("moon.jpg", "image/jpeg"),
      client_message_id: "moon",
      creator: await users("david"),
    });

    for (const message of [
      await messages("first"),
      await Message.withRichTextBody().find((await messages("first")).id),
      await Message.withRichTextBody().find(attachmentMessage.id),
    ] as Message[]) {
      await assertNoQueriesMatch(/message_search_index/, async () => {
        await (
          await message.boosts.createBang({ content: "🦞", booster: await users("jason") })
        ).destroyBang();
      });
    }
  });

  it("saving a new body replaces the old words in the index", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      body: "My hovercraft is full of eels",
      client_message_id: "earth",
      creator: await users("david"),
    });

    await ((await Message.find(message.id)) as Message).updateBang({
      body: "My hovercraft is full of sharks",
    });
    expect(await search("sharks")).toEqual([message.id]);
    expect(await search("eels")).toEqual([]);

    const found = (await Message.find(message.id)) as Message;
    await found.richTextBody;
    await found.body.setBody("My hovercraft is full of whales");
    await found.body.saveBang();
    expect(await search("whales")).toEqual([message.id]);
    expect(await search("sharks")).toEqual([]);
  });

  it("a new attachment replaces the old file name in the index", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      attachment: fixtureFileUpload("moon.jpg", "image/jpeg"),
      client_message_id: "moon",
      creator: await users("david"),
    });

    await ((await Message.find(message.id)) as Message).updateBang({
      attachment: fixtureFileUpload("pixel.bmp", "image/bmp"),
    });
    expect(await search("pixel")).toEqual([message.id]);
    expect(await search("moon")).toEqual([]);
  });

  it("search results are returned in message order", async () => {
    const created: Message[] = [];
    for (const body of ["first cat", "second cat", "third cat", "cat cat cat"]) {
      created.push(
        await (
          await rooms("designers")
        ).messages.createBang({
          body,
          client_message_id: body,
          creator: await users("david"),
        }),
      );
    }

    expect(await search("cat")).toEqual(ids(created));
  });

  it("the last page of matches holds the newest ones, read off the index without sorting every match", async () => {
    const created: Message[] = [];
    for (const body of ["first cat", "second cat", "third cat"]) {
      created.push(
        await (
          await rooms("designers")
        ).messages.createBang({
          body,
          client_message_id: body,
          creator: await users("david"),
        }),
      );
    }

    const queries: string[] = [];
    const collect = (...args: unknown[]) => {
      const payload = args.at(-1) as { sql: string };
      if (payload.sql.includes("message_search_index")) queries.push(payload.sql);
    };
    const designers = await rooms("designers");
    const page = (await Notifications.subscribed(collect, "sql.active_record", () =>
      designers.messages.search("cat").lastPageOfMatches(2),
    )) as Message[];

    expect(ids(page)).toEqual(ids(created.slice(-2)));
    const plan = await (
      await Message.leaseConnection()
    ).selectRows(`EXPLAIN QUERY PLAN ${sole(queries)}`);
    expect(plan.map((row) => row.at(-1)).join(" | ")).not.toMatch(/TEMP B-TREE/);
  });

  it("bounded search keeps older reachable hits behind inaccessible matches", async () => {
    const accessible = await (
      await rooms("designers")
    ).messages.createBang({
      body: "bounded sparse needle",
      creator: await users("david"),
    });
    const privateRoom = (await Room.createBang({
      name: "Private search history",
      type: "Rooms::Closed",
      creator: await users("jason"),
    })) as Room;
    const now = Time.current();
    const jason = await users("jason");
    const records = Array.from({ length: 1100 }, (_, i) => ({
      room_id: privateRoom.id,
      creator_id: jason.id,
      client_message_id: `private-${i}`,
      created_at: now,
      updated_at: now,
    }));
    const inserted = (
      (await Message.insertAllBang(records, { returning: ["id"] as never })) as {
        rows: unknown[][];
      }
    ).rows.flat();
    const connection = await Message.leaseConnection();
    for (const id of inserted) {
      await connection.execute(
        Message.sanitizeSql([
          "INSERT INTO message_search_index(rowid,body) VALUES (?,?)",
          id,
          "bounded sparse needle",
        ]),
      );
    }
    expect(ids(await Message.searchReachable(await users("david"), "bounded sparse"))).toEqual([
      accessible.id,
    ]);
    await (await rooms("designers")).memberships.where({ user: await users("david") }).deleteAll();
    expect(await Message.searchReachable(await users("david"), "bounded sparse")).toHaveLength(0);
  });

  it("rich text body is converted to plain text for indexing", async () => {
    const message = await (
      await rooms("designers")
    ).messages.createBang({
      body: "<span>My hovercraft is full of eels</span>",
      client_message_id: "earth",
      creator: await users("david"),
    });

    expect(await search("span")).toEqual([]);
    expect(await search("eel")).toEqual([message.id]);
  });
});
