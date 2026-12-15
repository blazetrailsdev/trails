import { beforeEach, describe, expect, it } from "vitest";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import type { Account } from "../../../app/models/account.ts";
import { Room } from "../../../app/models/room.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const accounts = (label: string) => fixture<Account>("accounts", label);

describe("Rooms::OpensControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show redirects to get general show", async () => {
    await t().get(t().roomsOpenUrl(await (await users("david")).rooms.opens().last()));
    t().assertRedirectedTo(t().roomUrl(await (await users("david")).rooms.opens().last()));
  });

  it("new", async () => {
    await t().get(t().newRoomsOpenUrl());
    t().assertResponse(":success");
  });

  it("create", async () => {
    await t().assertTurboStreamBroadcasts("rooms", { count: 1 }, async () => {
      await t().post(t().roomsOpensUrl(), { params: { room: { name: "My New Room" } } });
    });

    expect(await User.count()).toEqual(await (await Room.last())!.memberships.count());
    t().assertRedirectedTo(t().roomUrl(await Room.last()));
  });

  it("create forbidden by non-admin when account restricts creation to admins", async () => {
    // Upstream test/controllers/rooms/opens_controller_test.rb:28 writes `settings.restrict_room_creation_to_administrators` (has_json, Rails 8.2); Rails 8.1.4.1 store_accessor by operator ruling (2026-12-15).
    (await accounts("signal")).restrict_room_creation_to_administrators = true;
    await (await accounts("signal")).saveBang();

    await t().signIn("jz");
    await t().post(t().roomsOpensUrl(), { params: { room: { name: "My New Room" } } });
    t().assertResponse(":forbidden");
  });

  it("only admins or creators can update", async () => {
    await t().signIn("jz");

    await t().assertTurboStreamBroadcasts("rooms", { count: 0 }, async () => {
      await t().put(t().roomsOpenUrl(await rooms("hq")), {
        params: { room: { name: "New Name" } },
      });
    });

    t().assertResponse(":forbidden");
    expect((await (await rooms("hq")).reload()).name).toBeTruthy();
  });

  it("update", async () => {
    await t().assertTurboStreamBroadcasts("rooms", { count: 1 }, async () => {
      await t().put(t().roomsOpenUrl(await rooms("pets")), {
        params: { room: { name: "New Name" } },
      });
    });

    t().assertRedirectedTo(t().roomUrl(await rooms("pets")));
    expect((await (await rooms("pets")).reload()).name).toBeTruthy();
  });

  it("update a closed room to be open", async () => {
    await t().put(t().roomsOpenUrl(await rooms("designers")), {
      params: { room: { name: "Doesn't matter" } },
    });
    expect(await User.count()).toEqual(await (await rooms("designers")).memberships.count());
  });

  it("a direct room can't be promoted to open by its creator", async () => {
    await t().signIn("kevin");
    const direct = await rooms("bender_and_kevin");

    await t().put(t().roomsOpenUrl(direct), { params: { room: { name: "Watercooler" } } });

    expect((await Room.find(direct.id)).type).toEqual("Rooms::Direct");
    expect((await (await Room.find(direct.id)).userIds).sort((a, b) => a - b)).toEqual(
      [(await users("bender")).id, (await users("kevin")).id].sort((a, b) => a - b),
    );
  });

  it("a direct room can't be promoted to open by an administrator either", async () => {
    const direct = await rooms("david_and_kevin");

    await t().put(t().roomsOpenUrl(direct), { params: { room: { name: "Watercooler" } } });

    expect((await Room.find(direct.id)).type).toEqual("Rooms::Direct");
    expect((await (await Room.find(direct.id)).userIds).sort((a, b) => a - b)).toEqual(
      [(await users("david")).id, (await users("kevin")).id].sort((a, b) => a - b),
    );
  });
});
