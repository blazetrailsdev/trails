import type { Base } from "@blazetrails/activerecord";
import { Store, type Entry } from "@blazetrails/solid-cache";
import { describe, expectTypeOf, it } from "vitest";

describe("Store", () => {
  it("reads and writes", () => {
    const store = new Store({ expiresIn: 60, namespace: "app" });
    expectTypeOf(store.read("a")).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf(store.fetch("a", async () => 1)).toEqualTypeOf<Promise<unknown>>();
    expectTypeOf<InstanceType<typeof Entry>>().toExtend<Base>();
    // @ts-expect-error Ruby raises TypeError: no implicit conversion of String into Hash
    new Store("app");
  });
});
