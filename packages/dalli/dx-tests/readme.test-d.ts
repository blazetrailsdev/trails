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

  it("names the options each request reads", () => {
    void client.set("abc", "1", 60, { raw: true });
    void client.get("abc", { raw: true, pToken: "proxy" });
    void client.delete("abc", { invalidate: true, tombstoneTtl: 30 });
    void client.getWithMetadata("abc", { returnHitStatus: true });
    void client.getWithMetadata("abc", { returnCas: false, skipLruBump: true });
    // @ts-expect-error Ruby raises ArgumentError: tombstone_ttl requires invalidate: true
    void client.delete("abc", { tombstoneTtl: 30 });
    // @ts-expect-error `rwa` is misspelt
    void client.set("abc", "1", 60, { rwa: true });
    // @ts-expect-error `namespce` is misspelt
    new Client("localhost:11211", { namespce: "app_v1" });
  });

  it("rejects a key that is not a string", () => {
    // @ts-expect-error Ruby raises ArgumentError: key cannot be blank
    client.get(null);
  });
});
