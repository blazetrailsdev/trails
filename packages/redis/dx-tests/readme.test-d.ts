import { Redis } from "@blazetrails/redis";
import { describe, expectTypeOf, it } from "vitest";

describe("Redis", () => {
  const redis = new Redis({ url: "redis://localhost:6379/1" });

  it("answers what each command does", () => {
    expectTypeOf(redis.get("key")).toEqualTypeOf<Promise<string | null>>();
    expectTypeOf(redis.incr("n")).toEqualTypeOf<Promise<number>>();
    expectTypeOf(redis.exists("a", "b")).toEqualTypeOf<Promise<number>>();
    expectTypeOf(redis.isExists("a")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(redis.lrange("list", 0, -1)).toEqualTypeOf<Promise<string[]>>();
    expectTypeOf(redis.hgetall("h")).toEqualTypeOf<Promise<Record<string, string>>>();
  });

  it("rejects a command with no key", () => {
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1)
    redis.get();
  });
});
