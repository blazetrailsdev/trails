import { Context, Response } from "@blazetrails/rack-cache";
import { describe, expectTypeOf, it } from "vitest";

describe("Context", () => {
  it("wraps an app", () => {
    const cache = new Context(
      async () => [200, {}, []],
      { verbose: true },
      (context) => {
        context.set("default_ttl", 60);
      },
    );
    expectTypeOf(cache.call({})).toEqualTypeOf<
      Promise<[number, Record<string, string>, unknown]>
    >();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    new Context();
  });
});

describe("Response", () => {
  it("answers its freshness", () => {
    const response = new Response(200, {}, []);
    expectTypeOf(response.isFresh()).toEqualTypeOf<boolean | null>();
    expectTypeOf(response.maxAge).toEqualTypeOf<number | null>();
    expectTypeOf(response.age).toEqualTypeOf<number>();
  });
});
