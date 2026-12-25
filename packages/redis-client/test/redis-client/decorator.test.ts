import { Decorator, RedisClient } from "@blazetrails/redis-client";
import type { Included } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RedisClientTests } from "../shared/redis-client-tests.js";
import { ClientTest, tcpConfig } from "../support/client-test-helper.js";

const Commands = {
  isExists(this: { call(...args: unknown[]): unknown }, key: string): unknown {
    return this.call("EXISTS", key, (c: number) => c > 0);
  },
};

class MyDecorator extends Decorator.create(Commands) {
  isTest(): boolean {
    return true;
  }
}

function DecoratorTests(t: ClientTest<MyDecorator>): void {
  RedisClientTests(t);

  it("custom command helpers", async () => {
    await t.redis.call("SET", "key", "hello");
    expect(await t.redis.call("EXISTS", "key")).toBe(1);
    expect(await t.redis.isExists("key")).toBe(true);
    expect(
      await t.redis.pipelined((p) => (p as unknown as Included<typeof Commands>).isExists("key")),
    ).toEqual([true]);
    expect(
      await t.redis.multi((p) => (p as unknown as Included<typeof Commands>).isExists("key")),
    ).toEqual([true]);
  });

  it("client methods not available on pipelines", async () => {
    expect(t.redis.isTest()).toBe(true);

    await t.redis.pipelined((pipeline) => {
      expect("isTest" in pipeline).toBe(false);
    });

    await t.redis.multi((pipeline) => {
      expect("isTest" in pipeline).toBe(false);
    });
  });
}

describe("DecoratorTest", () => {
  const t = new ClientTest(
    (overrides) =>
      new MyDecorator(RedisClient.config({ ...tcpConfig(), ...overrides }).newClient()),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  DecoratorTests(t);
});

describe("PooledDecoratorTest", () => {
  const t = new ClientTest(
    (overrides) => new MyDecorator(RedisClient.config({ ...tcpConfig(), ...overrides }).newPool()),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  DecoratorTests(t);
});
