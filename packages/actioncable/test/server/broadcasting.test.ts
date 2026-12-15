import { ActiveSupportJSON } from "@blazetrails/activesupport";
import {
  assertNotification,
  assertNotificationsCount,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { beforeEach, describe, expect, it } from "vitest";
import "../support/test-helper.js";
import { TestServer } from "../support/stubs/test-server.js";

describe("BroadcastingTest", () => {
  let server: TestServer;
  let broadcasting: string;
  let broadcaster: ReturnType<TestServer["broadcasterFor"]>;

  beforeEach(() => {
    server = new TestServer();
    broadcasting = "test_queue";
    broadcaster = server.broadcasterFor(broadcasting);
  });

  it("fetching a broadcaster converts the broadcasting queue to a string", () => {
    expect(broadcaster.broadcasting).toBe("test_queue");
  });

  it("broadcast generates notification", async () => {
    const message = { body: "test message" };
    const expectedPayload = { broadcasting, message, coder: ActiveSupportJSON };

    await assertNotificationsCount("broadcast.action_cable", 1, async () => {
      await assertNotification("broadcast.action_cable", expectedPayload, async () => {
        await server.broadcast(broadcasting, message);
      });
    });
  });

  it("broadcaster from broadcaster_for generates notification", async () => {
    const message = { body: "test message" };
    const expectedPayload = { broadcasting, message, coder: ActiveSupportJSON };

    await assertNotificationsCount("broadcast.action_cable", 1, async () => {
      await assertNotification("broadcast.action_cable", expectedPayload, async () => {
        await broadcaster.broadcast(message);
      });
    });
  });
});
