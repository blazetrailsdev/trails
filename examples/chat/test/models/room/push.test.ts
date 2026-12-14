import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { Trails } from "@blazetrails/trailties";
import { ExpiredSubscription, WebPush } from "@blazetrails/web-push";
import {
  fixture,
  mentionAttachmentFor,
  stubWebPushDnsResolution,
  useTestCase,
} from "../../test-helper.ts";
import { PushMessageJob } from "../../../app/jobs/room/push-message-job.ts";
import type { Membership } from "../../../app/models/membership.ts";
import { Subscription } from "../../../app/models/push/subscription.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";
import type { Pool } from "../../../lib/web-push/pool.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);
const memberships = (label: string) => fixture<Membership>("memberships", label);
const webPushPool = () =>
  (Trails.application.config.x as unknown as { webPushPool: Pool }).webPushPool;

async function waitForPoolTasks(pool: Pool["deliveryPool"], count: number): Promise<void> {
  const start = Date.now();
  const timeout = 200;
  while (pool.completedTaskCount < count) {
    if (Date.now() - start > timeout) throw new Error("Timeout waiting for pool tasks to complete");
    await new Promise((resolve) => setTimeout(resolve, timeout / 10));
  }
}
const waitForWebPushDeliveryPoolTasks = (count: number) =>
  waitForPoolTasks(webPushPool().deliveryPool, count);
const waitForInvalidationPoolTasks = (count: number) =>
  waitForPoolTasks(webPushPool().invalidationPool, count);

describe("Room::PushTest", () => {
  const t = useTestCase();
  beforeEach(() => stubWebPushDnsResolution());
  afterEach(() => vi.restoreAllMocks());

  const postToDesignersMentioningKevin = async () =>
    (await rooms("designers")).messages.createBang({
      body: `Hey ${await mentionAttachmentFor("kevin")}`,
      client_message_id: "earth",
      creator: await users("david"),
    });

  async function pushedUsers(block: () => Promise<unknown>): Promise<number[]> {
    const queued: Subscription[] = [];
    vi.spyOn(webPushPool(), "queue").mockImplementation(async (_payload, subscriptions) => {
      queued.push(
        ...(await (subscriptions as unknown as { toArray(): Promise<Subscription[]> }).toArray()),
      );
    });
    await t().performEnqueuedJobs({ only: PushMessageJob }, block);
    return [...new Set(queued.map((subscription) => subscription.user_id as number))];
  }

  it("deliver new message to other room users with push subscriptions", async () => {
    const taskCount =
      ((await Subscription.count()) as number) -
      ((await (await users("david")).pushSubscriptions.count()) as number);
    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
      await (
        await rooms("hq")
      ).messages.createBang({
        body: "This is from earth",
        client_message_id: "earth",
        creator: await users("david"),
      });
    });
    await waitForWebPushDeliveryPoolTasks(taskCount);
    expect(payloadSend).toHaveBeenCalledTimes(taskCount);
  });

  it("notifies subscribed users", async () => {
    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
      await (
        await rooms("designers")
      ).messages.createBang({
        body: "This is from earth",
        client_message_id: "earth",
        creator: await users("david"),
      });
    });
    await waitForWebPushDeliveryPoolTasks(2);
    expect(payloadSend).toHaveBeenCalledTimes(2);

    await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
      await (
        await rooms("designers")
      ).messages.createBang({
        body: `Hey ${await mentionAttachmentFor("kevin")}`,
        client_message_id: "earth",
        creator: await users("david"),
      });
    });
    await waitForWebPushDeliveryPoolTasks(5);
    expect(payloadSend).toHaveBeenCalledTimes(5);
  });

  it("does not notify for connected rooms", async () => {
    await (await memberships("kevin_designers")).connected();

    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
      await (
        await rooms("designers")
      ).messages.createBang({
        body: "Hey @kevin",
        client_message_id: "earth",
        creator: await users("david"),
      });
    });
    await waitForWebPushDeliveryPoolTasks(2);
    expect(payloadSend).toHaveBeenCalledTimes(2);
  });

  it("does not notify for invisible rooms", async () => {
    await (await memberships("kevin_designers")).updateBang({ involvement: "invisible" });

    const payloadSend = vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);
    await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
      await (
        await rooms("designers")
      ).messages.createBang({
        body: "Hey @kevin",
        client_message_id: "earth",
        creator: await users("david"),
      });
    });
    await waitForWebPushDeliveryPoolTasks(2);
    expect(payloadSend).toHaveBeenCalledTimes(2);
  });

  it("destroys invalid subscriptions", async () => {
    await (await memberships("kevin_designers")).updateBang({ involvement: "invisible" });

    const payloadSend = vi
      .spyOn(WebPush, "payloadSend")
      .mockRejectedValue(
        new ExpiredSubscription(
          { body: null } as unknown as ConstructorParameters<typeof ExpiredSubscription>[0],
          "example.com",
        ),
      );
    await assertDifference(
      async () => (await Subscription.count()) as number,
      -2,
      async () => {
        await t().performEnqueuedJobs({ only: PushMessageJob }, async () => {
          await (
            await rooms("designers")
          ).messages.createBang({
            body: "Hey @kevin",
            client_message_id: "earth",
            creator: await users("david"),
          });
        });
        await waitForWebPushDeliveryPoolTasks(2);
        await waitForInvalidationPoolTasks(2);
      },
    );
    expect(payloadSend).toHaveBeenCalledTimes(2);
  });

  it("does not notify banned users", async () => {
    await (await users("kevin")).ban();

    expect(await pushedUsers(postToDesignersMentioningKevin)).not.toContain(
      (await users("kevin")).id,
    );
  });

  it("notifies users again once they're unbanned", async () => {
    await (await users("kevin")).ban();
    await (await users("kevin")).unban();

    expect(await pushedUsers(postToDesignersMentioningKevin)).toContain((await users("kevin")).id);
  });

  it("does not notify banned users of direct messages", async () => {
    await (await users("kevin")).ban();

    const pushed = await pushedUsers(async () =>
      (await rooms("david_and_kevin")).messages.createBang({
        body: "Just between us",
        client_message_id: "earth",
        creator: await users("david"),
      }),
    );
    expect(pushed).not.toContain((await users("kevin")).id);
  });

  it("notifies active users mentioned", async () => {
    expect(await pushedUsers(postToDesignersMentioningKevin)).toContain((await users("kevin")).id);
  });
});
