import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { InertiaRails, RawJson } from "../../lib/index.js";
import { ActiveSupportJSON, HashWithIndifferentAccess, seconds } from "@blazetrails/activesupport";
import { MemoryStore } from "@blazetrails/activesupport";
import { travel } from "@blazetrails/activesupport/testing/time-helpers";
import { mimicController } from "../support/shared-examples.js";

describe("InertiaRails::CachedProp", () => {
  describe("InertiaRails.cache(key) { block }", () => {
    it("caches the block result and returns RawJson", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      let callCount = 0;
      const prop = InertiaRails.cache("stats", () => {
        callCount += 1;
        return { count: 42 };
      });
      const controller = mimicController();
      const result = await prop.call(controller);
      expect(result).toBeInstanceOf(RawJson);
      expect(ActiveSupportJSON.encode(result)).toEqual(JSON.stringify({ count: 42 }));
      expect(callCount).toBe(1);
      const result2 = await prop.call(controller);
      expect(result2).toBeInstanceOf(RawJson);
      expect(ActiveSupportJSON.encode(result2)).toEqual(JSON.stringify({ count: 42 }));
      expect(callCount).toBe(1);
    });
  });

  describe("InertiaRails.cache(key) { serializer }", () => {
    it("caches what the serializer returns, not its instance variables", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const user = new (class {
        secret = "hunter2";
        toInertia() {
          return { name: "Jonathan" };
        }
      })();
      const controller = mimicController();
      await InertiaRails.cache("user", () => ({
        user: user,
        list: [user],
        options: new HashWithIndifferentAccess({ user: user }),
      })).call(controller);
      expect(await cacheStore.read("inertia_rails/@2/user")).toEqual(
        JSON.stringify({
          user: { name: "Jonathan" },
          list: [{ name: "Jonathan" }],
          options: { user: { name: "Jonathan" } },
        }),
      );
    });

    it("evaluates closures and prop types the serializer returns, since the value is replayed to every visit", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const course = {
        toInertia() {
          return { title: () => "Ruby", students: InertiaRails.optional(() => 12) };
        },
      };
      const controller = mimicController();
      const result = await InertiaRails.cache("course", () => course).call(controller);
      expect(ActiveSupportJSON.encode(result)).toEqual(
        JSON.stringify({ title: "Ruby", students: 12 }),
      );
    });

    it("ignores entries cached before serializers were resolved", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      await cacheStore.write("inertia_rails/user", '{"secret":"hunter2"}');
      const controller = mimicController();
      const result = await InertiaRails.cache("user", () => ({ name: "Jonathan" })).call(
        controller,
      );
      expect(ActiveSupportJSON.encode(result)).toEqual(JSON.stringify({ name: "Jonathan" }));
    });
  });

  describe("InertiaRails.cache(key, expires_in: ...) { block }", () => {
    it("accepts positional key with keyword options", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const prop = InertiaRails.cache("stats", { expiresIn: seconds(1) }, () => "value");
      const controller = mimicController();
      await prop.call(controller);
      expect(await cacheStore.read("inertia_rails/@2/stats")).toBe('"value"');
    });
  });

  describe("InertiaRails.cache(ar_object) { block }", () => {
    it("derives key from cache_key_with_version", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const arObject = { cacheKeyWithVersion: () => "posts/1-20260410" };
      const prop = InertiaRails.cache(arObject, () => ({ title: "Hello" }));
      const controller = mimicController();
      await prop.call(controller);
      expect(await cacheStore.read("inertia_rails/@2/posts/1-20260410")).toEqual(
        JSON.stringify({ title: "Hello" }),
      );
    });
  });

  describe("InertiaRails.cache(ar_object, expires_in: ...) { block }", () => {
    it("accepts AR object with keyword options", async () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const arObject = { cacheKeyWithVersion: () => "posts/1-20260410" };
      const prop = InertiaRails.cache(arObject, { expiresIn: seconds(1) }, () => "value");
      const controller = mimicController();
      await prop.call(controller);
      expect(await cacheStore.read("inertia_rails/@2/posts/1-20260410")).toBe('"value"');
      travel(seconds(2));
      expect(await cacheStore.read("inertia_rails/@2/posts/1-20260410")).toBeNull();
    });
  });
});
