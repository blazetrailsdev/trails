import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Base, Relation } from "@blazetrails/activerecord";
import { Notifications } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Trails } from "@blazetrails/trailties";
import { WebPush } from "@blazetrails/web-push";
import { PointError } from "@blazetrails/ruby-compat/openssl-pkey-ec";
import { fixture, stubWebPushDnsResolution, useTestCase } from "../../test-helper.ts";
import type { Membership } from "../../../app/models/membership.ts";
import { Subscription } from "../../../app/models/push/subscription.ts";
import type { Room } from "../../../app/models/room.ts";
import type { User } from "../../../app/models/user.ts";
import { Pool } from "../../../lib/web-push/pool.ts";

const memberships = (label: string) => fixture<Membership>("memberships", label);
const users = (...labels: string[]) => Promise.all(labels.map((l) => fixture<User>("users", l)));

describe("WebPush::PoolTest", () => {
  useTestCase();
  let pool: Pool;
  let payload: Record<string, unknown>;

  beforeEach(async () => {
    stubWebPushDnsResolution();
    pool = (Trails.configuration!.x as unknown as { webPushPool: Pool }).webPushPool;
    const room = await fixture<Room>("rooms", "designers");
    payload = { title: "Designers", body: "Hello", path: `/rooms/${room.id}` };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const userIds = async (...labels: string[]): Promise<unknown[]> =>
    (await users(...labels)).map((u) => u.id);
  const subscriptionsOf = (ids: unknown[]): Relation<Subscription> =>
    Subscription.where({ user_id: ids });

  async function waitForDeliveries(count: number): Promise<void> {
    const executor = (pool as unknown as { deliveryPool: { completedTaskCount: number } })
      .deliveryPool;
    await expect
      .poll(() => executor.completedTaskCount, { timeout: 2_000, interval: 10 })
      .toBeGreaterThanOrEqual(count);
  }

  async function countQueries(block: () => Promise<unknown>): Promise<number> {
    let count = 0;
    const counter = (
      _name: string,
      _start: unknown,
      _finish: unknown,
      _id: unknown,
      data: { name?: string; cached?: boolean },
    ) => {
      if (data.name !== "SCHEMA" && !data.cached) count += 1;
    };
    await (Base as unknown as { uncached(b: () => Promise<unknown>): Promise<unknown> }).uncached(
      () => Notifications.subscribed(counter, "sql.active_record", block),
    );
    return count;
  }

  it("every notification carries its subscriber's unread room count as the badge", async () => {
    await (await memberships("jason_pets")).updateBang({ unread_at: Time.current() });
    await (await memberships("kevin_hq")).updateBang({ unread_at: Time.current() });
    await (await memberships("kevin_david_and_kevin")).updateBang({ unread_at: Time.current() });
    const subscriptions = subscriptionsOf(await userIds("david", "jason", "kevin"));
    const expected: Record<string, number> = {};
    for (const subscription of await subscriptions.toArray()) {
      const user = await subscription.user;
      expected[subscription.endpoint as string] = await user.memberships.unread().count();
    }
    expect(Object.values(expected).toSorted()).toEqual([0, 1, 2]);

    const badges: Record<string, unknown> = {};
    vi.spyOn(WebPush, "payloadSend").mockImplementation((async (options: {
      endpoint: string;
      message: string;
    }) => {
      badges[options.endpoint] = (
        JSON.parse(options.message) as { options: { data: { badge: unknown } } }
      ).options.data.badge;
    }) as never);
    await pool.queue(payload as never, subscriptions);
    await waitForDeliveries(3);

    expect(badges).toEqual(expected);
  });

  it("queueing counts unread rooms per batch, not per subscription", async () => {
    vi.spyOn(WebPush, "payloadSend").mockResolvedValue(undefined as never);

    const two = subscriptionsOf(await userIds("david", "jason"));
    const four = subscriptionsOf(await userIds("david", "jason", "jz", "kevin"));
    expect([await two.count(), await four.count()]).toEqual([2, 4]);

    const queriesForTwo = await countQueries(() => pool.queue(payload as never, two));
    const queriesForFour = await countQueries(() => pool.queue(payload as never, four));
    await waitForDeliveries(6);

    expect(queriesForTwo).toBe(queriesForFour);
  });

  it("a delivery failing on any OpenSSL error invalidates the subscription", async () => {
    vi.spyOn(WebPush, "payloadSend").mockRejectedValue(new PointError("invalid point"));
    const invalidated: unknown[] = [];
    const failing = new Pool({
      invalidSubscriptionHandler: (id: unknown) => void invalidated.push(id),
    });
    try {
      const subscriptions = subscriptionsOf(await userIds("david"));
      const ids = (await subscriptions.pluck("id")) as unknown[];
      await failing.queue(payload as never, subscriptions);
      await expect.poll(() => invalidated.length).toBe(ids.length);
      expect(invalidated.toSorted()).toEqual(ids.toSorted());
    } finally {
      await failing.shutdown();
    }
  });
});
