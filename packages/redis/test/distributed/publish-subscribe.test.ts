import {
  CannotDistribute,
  Distributed as RedisDistributed,
  SubscriptionError,
} from "@blazetrails/redis";
import { block } from "@blazetrails/ruby-compat/hash";
import type { Subscription } from "@blazetrails/redis/subscribe.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed, NODES } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedPublishSubscribe", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("subscribe and unsubscribe", async () => {
    await expect(
      async () =>
        await r().subscribe(
          "foo",
          "bar",
          block(() => {}),
        ),
    ).rejects.toThrow(CannotDistribute);

    await expect(
      async () =>
        await r().subscribe(
          "{qux}foo",
          "bar",
          block(() => {}),
        ),
    ).rejects.toThrow(CannotDistribute);
  });

  it("subscribe and unsubscribe with tags", async () => {
    let subscribed = false;
    let unsubscribed = false;
    let t1: unknown;
    let t2: unknown;
    let message: unknown;
    let onSubscribed!: () => void;
    const active = new Promise<void>((resolve) => (onSubscribed = resolve));

    const thread = r().subscribe(
      "foo",
      block((on: Subscription) => {
        on.subscribe((_channel, total) => {
          subscribed = true;
          t1 = total;
          onSubscribed();
        });

        on.message(async (_channel, msg) => {
          if (msg === "s1") {
            await r().unsubscribe();
            message = msg;
          }
        });

        on.unsubscribe((_channel, total) => {
          unsubscribed = true;
          t2 = total;
        });
      }),
    );

    await active;

    const publisher = await RedisDistributed.new([...NODES]);
    await publisher.publish("foo", "s1");
    await publisher.close();

    await thread;

    expect(subscribed).toBeTruthy();
    expect(t1).toBe(1);
    expect(unsubscribed).toBeTruthy();
    expect(t2).toBe(0);
    expect(message).toBe("s1");
  });

  it("subscribe within subscribe", async () => {
    const channels: unknown[] = [];

    await r().subscribe(
      "foo",
      block((on: Subscription) => {
        on.subscribe(async (channel) => {
          channels.push(channel);

          if (channel === "foo") await r().subscribe("bar");
          if (channel === "bar") await r().unsubscribe();
        });
      }),
    );

    expect(channels).toEqual(["foo", "bar"]);
  });

  it("other commands within a subscribe", async () => {
    await r().subscribe(
      "foo",
      block((on: Subscription) => {
        on.subscribe(async () => {
          await r().set("bar", "s2");
          await r().unsubscribe("foo");
        });
      }),
    );
  });

  it("subscribe without a block", async () => {
    await expect(async () => await r().subscribe("foo")).rejects.toThrow(SubscriptionError);
  });
});
