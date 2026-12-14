import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../lib/cache/memory-store.js";
import { Notifications } from "../../lib/notifications.js";
import {
  assertNoNotifications,
  captureNotifications,
} from "../../lib/testing/notification-assertions.js";

describe("NotificationAssertions", () => {
  it("renders a Regexp pattern as Ruby interpolates it", async () => {
    await expect(
      assertNoNotifications(/post\./, () => Notifications.instrument("post.submitted")),
    ).rejects.toThrow("Expected no notifications for (?-ims:post\\.) but found 1");
  });

  it("captures a cache cleanup payload with no key", async () => {
    const store = new MemoryStore();
    const [event] = await captureNotifications("cache_cleanup.active_support", () =>
      store.cleanup(),
    );
    expect(event.payload).toEqual({ size: 0, store: "ActiveSupport::Cache::MemoryStore" });
    expect("key" in event.payload).toBe(false);
  });
});
