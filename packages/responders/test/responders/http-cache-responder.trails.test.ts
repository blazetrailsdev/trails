import "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import { Time } from "@blazetrails/date";
import { HttpCacheResponder } from "../../lib/index.js";

const host = (resources: unknown[], overrides: Record<string, unknown> = {}) => {
  const response: { lastModified?: unknown } = {};
  return {
    _httpCache: null,
    controller: { response },
    request: { fresh: () => false },
    resource: resources.at(-1),
    resources,
    head: () => null,
    isGet: () => true,
    isDoHttpCache: HttpCacheResponder.isDoHttpCache,
    doHttpCacheBang: HttpCacheResponder.doHttpCacheBang,
    isPersisted: HttpCacheResponder.isPersisted,
    ...overrides,
  };
};

describe("HttpCacheResponder", () => {
  it("uses the newest updated_at whatever the resource order", async () => {
    const older = { updatedAt: Time.utc(2008) };
    const newer = { updatedAt: Time.utc(2009) };

    for (const resources of [
      [older, newer],
      [newer, older],
    ]) {
      const responder = host(resources);
      await HttpCacheResponder.doHttpCacheBang.call(responder);
      expect((responder.controller.response.lastModified as Time).year).toBe(2009);
    }
  });

  it("ignores an updated_at that does not respond to utc", async () => {
    const responder = host([{ updatedAt: "2009-01-01" }]);
    await HttpCacheResponder.doHttpCacheBang.call(responder);
    expect(responder.controller.response.lastModified).toBeUndefined();
  });

  it("does not ask persisted? on a non-GET request", () => {
    const isPersisted = vi.fn(() => true);
    const responder = host([{ updatedAt: Time.utc(2009) }], { isGet: () => false, isPersisted });
    expect(HttpCacheResponder.isDoHttpCache.call(responder)).toBe(false);
    expect(isPersisted).not.toHaveBeenCalled();
  });
});
