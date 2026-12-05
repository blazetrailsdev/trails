import { beforeEach, describe, expect, it } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Rooms::DirectsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("create", async () => {
    await t().post(t().roomsDirectsUrl(), { params: { user_ids: [(await users("jz")).id] } });

    const room = (await Room.last())!;
    t().assertRedirectedTo(t().roomUrl(room));
    expect(await room.users.isInclude(await users("david"))).toBeTruthy();
    expect(await room.users.isInclude(await users("jz"))).toBeTruthy();
  });

  it("create only once per user set", async () => {
    await assertDifference(
      () => Room.all().count(),
      +1,
      async () => {
        await t().post(t().roomsDirectsUrl(), { params: { user_ids: [(await users("jz")).id] } });
        await t().post(t().roomsDirectsUrl(), { params: { user_ids: [(await users("jz")).id] } });
      },
    );
  });

  it("destroy only allowed for all room users", async () => {
    await t().signIn("kevin");

    await assertDifference(
      () => Room.count(),
      -1,
      async () => {
        await t().performEnqueuedJobs({}, async () => {
          await t().delete(t().roomsDirectUrl(await rooms("david_and_kevin")));
          t().assertRedirectedTo(t().rootUrl());
        });
      },
    );
  });

  it("destroy can't reach a closed room the member didn't create", async () => {
    await t().signIn("kevin");

    await assertNoDifference(
      () => Room.count(),
      async () => {
        await t().delete(t().roomsDirectUrl(await rooms("designers")));
      },
    );

    expect((await (await rooms("designers")).reload()).isPersisted()).toBeTruthy();
  });

  it("destroy can't reach an open room the member didn't create", async () => {
    await t().signIn("kevin");

    await assertNoDifference(
      () => Room.count(),
      async () => {
        await t().delete(t().roomsDirectUrl(await rooms("hq")));
      },
    );

    expect((await (await rooms("hq")).reload()).isPersisted()).toBeTruthy();
  });

  it("destroy can't reach a room the member isn't in at all", async () => {
    await t().signIn("jz");

    await assertNoDifference(
      () => Room.count(),
      async () => {
        await t().delete(t().roomsDirectUrl(await rooms("david_and_kevin")));
      },
    );

    expect((await (await rooms("david_and_kevin")).reload()).isPersisted()).toBeTruthy();
  });
});
