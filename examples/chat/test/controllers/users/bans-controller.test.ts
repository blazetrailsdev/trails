import { beforeEach, describe, expect, it } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { fixture, useIntegrationTest } from "../../test-helper.ts";
import { Ban } from "../../../app/models/ban.ts";
import { RemoveBannedContentJob } from "../../../app/jobs/remove-banned-content-job.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);

describe("Users::BansControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("create bans user and creates ban records from sessions", async () => {
    const user = await users("kevin");
    await user.sessions.createBang({ ip_address: "203.0.113.1", user_agent: "Test" });
    await user.sessions.createBang({ ip_address: "203.0.113.2", user_agent: "Test" });

    await assertDifference(
      async () => (await Ban.count()) as number,
      2,
      async () => {
        await t().post(t().userBanUrl(user));
      },
    );

    t().assertRedirectedTo(t().userUrl(user));
    expect(await Ban.isExists({ ip_address: "203.0.113.1", user_id: user.id })).toBeTruthy();
    expect(await Ban.isExists({ ip_address: "203.0.113.2", user_id: user.id })).toBeTruthy();
  });

  it("create destroys user sessions", async () => {
    const user = await users("kevin");
    await user.sessions.createBang({ ip_address: "203.0.113.1", user_agent: "Test" });

    await assertDifference(
      async () => (await user.sessions.count()) as number,
      -1,
      async () => {
        await t().post(t().userBanUrl(user));
      },
    );
  });

  it("create enqueues RemoveBannedContentJob", async () => {
    const user = await users("kevin");

    await t().assertEnqueuedWith({ job: RemoveBannedContentJob, args: [user] }, async () => {
      await t().post(t().userBanUrl(user));
    });
  });

  it("RemoveBannedContentJob deletes messages", async () => {
    const user = await users("kevin");
    await user.sessions.createBang({ ip_address: "203.0.113.1", user_agent: "Test" });
    await user.messages.createBang({
      room: await rooms("hq"),
      body: "Test message",
      client_message_id: "test-123",
    });

    await t().performEnqueuedJobs({}, async () => {
      await t().post(t().userBanUrl(user));
    });

    expect(await (await user.reload()).messages.toArray()).toHaveLength(0);
  });

  it("non-admins cannot ban users", async () => {
    await t().signIn("kevin");

    await t().post(t().userBanUrl(await users("jz")));

    t().assertResponse(":forbidden");
  });

  it("destroy removes ban records and sets user to active", async () => {
    const user = await users("kevin");
    await user.sessions.createBang({ ip_address: "203.0.113.1", user_agent: "Test" });
    await user.ban();

    expect((await user.reload()).isBanned()).toBeTruthy();
    expect(await user.bans.count()).toEqual(1);

    await assertDifference(
      async () => (await Ban.count()) as number,
      -1,
      async () => {
        await t().delete(t().userBanUrl(user));
      },
    );

    t().assertRedirectedTo(t().userUrl(user));
    expect((await user.reload()).isActive()).toBeTruthy();
  });

  it("non-admins cannot unban users", async () => {
    await t().signIn("kevin");

    const user = await users("jz");
    await user.bannedBang();

    await t().delete(t().userBanUrl(user));

    t().assertResponse(":forbidden");
  });
});
