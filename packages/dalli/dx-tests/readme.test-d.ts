import { Client } from "@blazetrails/dalli";
import { describe, expectTypeOf, it } from "vitest";

describe("Client", () => {
  const client = new Client("localhost:11211", { namespace: "app_v1", compress: true });

  it("reads anything, and a cas number beside it", () => {
    expectTypeOf(client.get("abc")).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(client.getCas("abc")).toEqualTypeOf<Promise<[unknown, number]>>();
    expectTypeOf(client.getMulti("a", "b")).toEqualTypeOf<Promise<Map<string, unknown> | null>>();
    expectTypeOf(client.touch("abc", 60)).toEqualTypeOf<Promise<true | null>>();
  });

  it("answers what its block does", () => {
    expectTypeOf(client.quiet(() => 1)).toEqualTypeOf<Promise<number>>();
  });

  it("rejects a key that is not a string", () => {
    // @ts-expect-error Ruby raises ArgumentError: key cannot be blank
    client.get(null);
  });
});
