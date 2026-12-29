import { RedisClient } from "@blazetrails/redis-client";
import { describe, expectTypeOf, it } from "vitest";

describe("RedisClient", () => {
  const redis = new RedisClient(RedisClient.config({ host: "10.0.1.1" }));

  it("answers any reply", () => {
    expectTypeOf(redis.call("PING")).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(redis.call<number>("INCR", "n")).toEqualTypeOf<Promise<number>>();
    expectTypeOf(redis.pipelined((pipeline) => pipeline.call("SET", "a", "b"))).toEqualTypeOf<
      Promise<unknown[]>
    >();
  });

  it("rejects a port that is not a number", () => {
    // @ts-expect-error Ruby raises ArgumentError: invalid value for Integer(): "x"
    RedisClient.config({ port: { a: 1 } });
  });
});
