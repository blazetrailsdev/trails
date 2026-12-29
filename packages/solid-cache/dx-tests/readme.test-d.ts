import { Store, type Entry } from "@blazetrails/solid-cache";
import { describe, expectTypeOf, it } from "vitest";

describe("Store", () => {
  it("reads and writes", () => {
    const store = new Store({ expiresIn: 60, namespace: "app" });
    expectTypeOf(store.read("a")).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(store.fetch("a", async () => 1)).not.toBeAny();
    expectTypeOf<Entry>().not.toBeAny();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'delete' for a String
    new Store("app");
  });
});
