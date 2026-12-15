import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Account } from "../../../app/models/account.ts";
import { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const accounts = (label: string) => fixture<Account>("accounts", label);

describe("Rooms::ClosedsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show redirects to get general show", async () => {
    await t().get(t().roomsOpenUrl(await (await users("david")).rooms.closeds().last()));
    t().assertRedirectedTo(t().roomUrl(await (await users("david")).rooms.closeds().last()));
  });

  it("new", async () => {
    await t().get(t().newRoomsClosedUrl());
    t().assertResponse(":success");
  });

  it("create", async () => {
    await t().assertTurboStreamBroadcasts(
      [await users("david"), "rooms"],
      { count: 1 },
      async () => {
        await t().assertTurboStreamBroadcasts(
          [await users("kevin"), "rooms"],
          { count: 1 },
          async () => {
            await t().assertTurboStreamBroadcasts(
              [await users("jason"), "rooms"],
              { count: 1 },
              async () => {
                await t().post(t().roomsClosedsUrl(), {
                  params: {
                    room: { name: "My New Room" },
                    user_ids: [
                      (await users("david")).id,
                      (await users("kevin")).id,
                      (await users("jason")).id,
                    ],
                  },
                });
              },
            );
          },
        );
      },
    );

    const newRoom = await Room.last();
    expect(3).toEqual(await newRoom!.memberships.count());
    t().assertRedirectedTo(t().roomUrl(await Room.last()));
  });

  it("create forbidden by non-admin when account restricts creation to admins", async () => {
    // Upstream test/controllers/rooms/closeds_controller_test.rb:33 writes `settings.restrict_room_creation_to_administrators` (has_json, Rails 8.2); Rails 8.1.4.1 store_accessor by operator ruling (2026-12-15).
    (await accounts("signal")).restrict_room_creation_to_administrators = true;
    await (await accounts("signal")).saveBang();

    await t().signIn("jz");
    await t().post(t().roomsClosedsUrl(), {
      params: {
        room: { name: "My New Room" },
        user_ids: [(await users("david")).id, (await users("kevin")).id, (await users("jason")).id],
      },
    });
    t().assertResponse(":forbidden");
  });

  it("update with membership revisions", async () => {
    await assertDifference(
      async () => (await (await (await rooms("designers")).reload()).users.count()) as number,
      -1,
      async () => {
        await t().put(t().roomsClosedUrl(await rooms("designers")), {
          params: {
            room: { name: "New Name" },
            user_ids: (
              await (await rooms("designers")).users.without(await users("jason")).toArray()
            ).map((user) => user.id),
          },
        });
      },
    );

    t().assertRedirectedTo(t().roomUrl(await rooms("designers")));
    expect((await (await rooms("designers")).reload()).name).toBeTruthy();
  });

  it("update an open room to be closed", async () => {
    await t().put(t().roomsClosedUrl(await rooms("pets")), {
      params: {
        room: { name: "Doesn't matter" },
        user_ids: [(await users("david")).id, (await users("jason")).id],
      },
    });
    expect(2).toEqual(await (await rooms("pets")).memberships.count());
  });

  it("only admins or creators can update", async () => {
    await t().signIn("jz");

    await t().assertTurboStreamBroadcasts("rooms", { count: 0 }, async () => {
      await t().put(t().roomsClosedUrl(await rooms("designers")), {
        params: { room: { name: "New Name" } },
      });
    });

    t().assertResponse(":forbidden");
    expect((await (await rooms("designers")).reload()).name).toBeTruthy();
  });

  it("a direct room can't be converted to closed and have its participants revised", async () => {
    await t().signIn("kevin");
    const direct = await rooms("bender_and_kevin");

    await t().put(t().roomsClosedUrl(direct), {
      params: {
        room: { name: "Watercooler" },
        user_ids: [(await users("kevin")).id, (await users("jz")).id],
      },
    });

    expect((await Room.find(direct.id)).type).toEqual("Rooms::Direct");
    expect((await (await Room.find(direct.id)).userIds).sort((a, b) => a - b)).toEqual(
      [(await users("bender")).id, (await users("kevin")).id].sort((a, b) => a - b),
    );
  });

  it("remove yourself", async () => {
    await assertDifference(
      async () => (await (await users("david")).rooms.count()) as number,
      -1,
      async () => {
        await t().put(
          t().roomsClosedUrl(await rooms("designers"), {
            params: {
              room: { name: "Designers" },
              user_ids: [(await users("jason")).id, (await users("jz")).id],
            },
          }),
        );

        t().assertRedirectedTo(t().roomUrl(await rooms("designers")));
        await t().followRedirectBang();
        t().assertRedirectedTo(t().rootUrl());
      },
    );
  });
});
