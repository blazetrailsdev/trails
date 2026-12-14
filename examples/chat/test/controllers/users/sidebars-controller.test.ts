import { beforeEach, describe, expect, it } from "vitest";
import { domId } from "@blazetrails/actionview";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Users::SidebarsControllerTest", () => {
  const t = useIntegrationTest();
  const body = () => t().response.body;

  const unreadCount = async (direct: boolean) => {
    let count = 0;
    for (const m of await (await users("david")).memberships.toArray()) {
      const room = await m.room;
      if (room.isDirect() === direct && m.isUnread()) count++;
    }
    return count;
  };

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show", async () => {
    await t().get(t().userSidebarUrl());

    const opens = (
      (await users("david")).rooms as unknown as { opens(): { toArray(): Promise<Room[]> } }
    ).opens();
    for (const room of await opens.toArray()) {
      expect(body()).toMatch(new RegExp(room.name as string));
    }
  });

  it("unread directs", async () => {
    await (
      await rooms("david_and_jason")
    ).messages.createBang({ client_message_id: 999, body: "Hello", creator: await users("jason") });

    await t().get(t().userSidebarUrl());
    t().assertSelect(".unread", { count: await unreadCount(true) });
  });

  it("unread other", async () => {
    await (
      await rooms("watercooler")
    ).messages.createBang({ client_message_id: 999, body: "Hello", creator: await users("jason") });

    await t().get(t().userSidebarUrl());
    t().assertSelect(".unread", { count: await unreadCount(false) });
  });

  it("directs are ordered by room recency, not name", async () => {
    const older = await rooms("david_and_jason");
    const newer = await rooms("david_and_kevin");
    await older.updateColumn("updated_at", new Date(Date.now() - 2 * 86_400_000));
    await newer.updateColumn("updated_at", new Date(Date.now() - 60_000));

    await t().get(t().userSidebarUrl());

    expect(body().indexOf(domId(newer, "list"))).toBeLessThan(body().indexOf(domId(older, "list")));
  });

  it("shared rooms stay ordered by name", async () => {
    await t().get(t().userSidebarUrl());

    const shared = await (
      (
        await users("david")
      ).rooms as unknown as {
        withoutDirects(): { toArray(): Promise<Room[]> };
      }
    )
      .withoutDirects()
      .toArray();
    const sharedIds = shared
      .sort((a, b) =>
        (a.name as string).toLowerCase().localeCompare((b.name as string).toLowerCase()),
      )
      .map((room) => domId(room, "list"));
    const positions = sharedIds.map((id) => body().indexOf(id));

    expect(positions.every((p) => p >= 0)).toBeTruthy();
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});
