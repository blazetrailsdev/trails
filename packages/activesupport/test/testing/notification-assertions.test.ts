import { describe, expect, it } from "vitest";
import { Notifications } from "../../lib/notifications.js";
import { assertEmpty, Assertion, assertRaises } from "../../lib/testing/assertions.js";
import {
  assertNoNotifications,
  assertNotification,
  assertNotificationsCount,
  captureNotifications,
} from "../../lib/testing/notification-assertions.js";

describe("NotificationAssertionsTest", () => {
  it("assert notification", async () => {
    await assertNotification("post.submitted", { title: "Cool Post" }, () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    await assertNotification("post.submitted", { title: "Cool Post" }, () =>
      Notifications.instrument("post.submitted", { title: "Cool Post", body: "Cool Body" }),
    );

    await assertNotification("post.submitted", () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    await assertRaises(
      [Assertion],
      { match: /No post.submitted notifications were found/ },
      async () => {
        await assertNotification("post.submitted", { title: "Cool Post" }, () => null);
      },
    );

    const match = /No post.submitted notification with payload {:title=>"Cool Post"} was found/;
    await assertRaises([Assertion], { match }, async () => {
      await assertNotification("post.submitted", { title: "Cool Post" }, () =>
        Notifications.instrument("post.submitted", { title: "Cooler Post" }),
      );
    });

    let notification = await assertNotification("post.submitted", () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );
    expect(notification.name).toEqual("post.submitted");

    notification = await assertNotification("post.submitted", { title: "Cool Post" }, () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );
    expect(notification.name).toEqual("post.submitted");
  });

  it("assert notifications count", async () => {
    await assertNotificationsCount("post.submitted", 1, () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    await assertRaises(
      [Assertion],
      { match: /Expected 1 instead of 2 notifications for post.submitted/ },
      async () => {
        await assertNotificationsCount("post.submitted", 1, () => {
          Notifications.instrument("post.submitted", { title: "Cool Post" });
          Notifications.instrument("post.submitted", { title: "Cooler Post" });
        });
      },
    );

    await assertRaises(
      [Assertion],
      { match: /Expected 1 instead of 0 notifications for post.submitted/ },
      async () => {
        await assertNotificationsCount("post.submitted", 1, () => null);
      },
    );
  });

  it("assert no notifications", async () => {
    await assertNoNotifications("post.submitted", () => null);

    await assertRaises(
      [Assertion],
      { match: /Expected no notifications for post.submitted but found 1/ },
      async () => {
        await assertNoNotifications("post.submitted", () =>
          Notifications.instrument("post.submitted", { title: "Cool Post" }),
        );
      },
    );

    await assertRaises(
      [Assertion],
      { match: /Expected no notifications but found 1/ },
      async () => {
        await assertNoNotifications(() =>
          Notifications.instrument("post.submitted", { title: "Cool Post" }),
        );
      },
    );
  });

  it("capture notifications", async () => {
    let notifications = await captureNotifications("post.submitted", () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    expect(notifications.length).toEqual(1);
    expect(notifications[0].name).toEqual("post.submitted");
    expect(notifications[0].payload).toEqual({ title: "Cool Post" });

    notifications = await captureNotifications(/post\./, () =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    expect(notifications.length).toEqual(1);
    expect(notifications[0].name).toEqual("post.submitted");
    expect(notifications[0].payload).toEqual({ title: "Cool Post" });

    notifications = await captureNotifications(() =>
      Notifications.instrument("post.submitted", { title: "Cool Post" }),
    );

    expect(notifications.length).toEqual(1);
    expect(notifications[0].name).toEqual("post.submitted");
    expect(notifications[0].payload).toEqual({ title: "Cool Post" });

    notifications = await captureNotifications("post.submitted", () => null);

    assertEmpty(notifications);
  });
});
