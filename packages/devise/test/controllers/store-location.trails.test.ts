import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { StoreLocation } from "../../lib/index.js";
import { User } from "../trails-app/app/active-record/user.js";

function host(navigational = true) {
  const store = new Map<string, unknown>();
  const session = {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async set(key: string, value: unknown) {
      store.set(key, value);
    },
    async delete(key: string) {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    },
  };
  return {
    store,
    controller: Object.assign(Object.create(StoreLocation) as typeof StoreLocation, {
      session,
      isNavigationalFormat: () => navigational,
    }),
  };
}

describe("Devise::Controllers::StoreLocation", () => {
  it("stores the path, query and fragment of a location under the scope's key", async () => {
    for (const [location, stored] of [
      ["/foo", "/foo"],
      ["http://example.com/foo?bar=1", "/foo?bar=1"],
      ["http://example.com/foo?bar=1#baz", "/foo?bar=1#baz"],
      ["http://example.com//evil.example.org/path", "/evil.example.org/path"],
      ["//evil.example.org/path", "/path"],
      ["/foo#baz", "/foo#baz"],
    ]) {
      const { controller, store } = host();
      await controller.storeLocationFor("user", location);
      expect(store.get("user_return_to")).toBe(stored);
    }
  });

  it("stores nothing for a nil or invalid location", async () => {
    for (const location of [null, "http://exa mple.com/a b"]) {
      const { controller, store } = host();
      await controller.storeLocationFor("user", location);
      expect(store.size).toBe(0);
    }
  });

  it("finds the scope of a resource", async () => {
    const { controller, store } = host();
    await controller.storeLocationFor(new User(), "/foo");
    expect([...store.keys()]).toEqual(["user_return_to"]);
  });

  it("deletes the stored location when the format is navigational", async () => {
    const { controller, store } = host(true);
    await controller.storeLocationFor("admin", "/foo");
    expect(await controller.storedLocationFor("admin")).toBe("/foo");
    expect(store.size).toBe(0);
    expect(await controller.storedLocationFor("admin")).toBeNull();
  });

  it("keeps the stored location when the format is not navigational", async () => {
    const { controller, store } = host(false);
    await controller.storeLocationFor("admin", "/foo");
    expect(await controller.storedLocationFor("admin")).toBe("/foo");
    expect(store.get("admin_return_to")).toBe("/foo");
  });
});
