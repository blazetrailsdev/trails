import { GC } from "@blazetrails/ruby-compat/gc";
import { afterEach, expect, it, vi } from "vitest";
import { GarbageCollector } from "../lib/contrib/garbagecollector.js";

afterEach(() => vi.restoreAllMocks());

it("starts a collection once the app has answered, and when it raises", async () => {
  const order: string[] = [];
  vi.spyOn(GC, "start").mockImplementation(() => {
    order.push("gc");
    return null;
  });
  const ok = new GarbageCollector(async () => {
    order.push("app");
    return [200, {}, []];
  });
  await ok.call({});
  const failing = new GarbageCollector(async () => {
    throw new Error("boom");
  });
  await expect(failing.call({})).rejects.toThrow("boom");
  expect(order).toEqual(["app", "gc", "gc"]);
});
