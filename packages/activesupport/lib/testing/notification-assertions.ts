import { slice } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { symbolizeKeys } from "../hash-utils.js";
import { Notifications } from "../notifications.js";
import type { Event, EventPayload } from "../notifications/instrumenter.js";
import { assertEmpty, assertEqual, assertNotEmpty, assertNotNil } from "./assertions.js";

type Block = () => unknown;

export async function assertNotification(
  pattern: string | RegExp,
  payload: EventPayload | Block | null = null,
  block?: Block,
): Promise<Event> {
  if (typeof payload === "function") {
    block = payload;
    payload = null;
  }
  const notifications = await captureNotifications(pattern, block);
  assertNotEmpty(notifications, `No ${rbObjAsString(pattern)} notifications were found`);

  if (payload == null) return notifications[0];

  const notification = notifications.find((notification) =>
    rbEqual(slice(notification.payload, ...Object.keys(payload)), payload),
  );
  assertNotNil(
    notification,
    `No ${rbObjAsString(pattern)} notification with payload ${rbInspect(symbolizeKeys(payload))} was found`,
  );

  return notification!;
}

/** @missingRailsCall count — PERMANENT */
export async function assertNotificationsCount(
  pattern: string | RegExp,
  count: number,
  block?: Block,
): Promise<void> {
  const actualCount = (await captureNotifications(pattern, block)).length;
  assertEqual(
    count,
    actualCount,
    `Expected ${count} instead of ${actualCount} notifications for ${rbObjAsString(pattern)}`,
  );
}

export async function assertNoNotifications(
  pattern: string | RegExp | Block | null = null,
  block?: Block,
): Promise<void> {
  if (typeof pattern === "function") {
    block = pattern;
    pattern = null;
  }
  const notifications = await captureNotifications(pattern, block);
  const errorMessage =
    pattern != null
      ? `Expected no notifications for ${rbObjAsString(pattern)} but found ${notifications.length}`
      : `Expected no notifications but found ${notifications.length}`;
  assertEmpty(notifications, errorMessage);
}

export async function captureNotifications(
  pattern: string | RegExp | Block | null = null,
  block?: Block,
): Promise<Event[]> {
  if (typeof pattern === "function") {
    block = pattern;
    pattern = null;
  }
  const notifications: Event[] = [];
  await Notifications.subscribed((n: Event) => notifications.push(n), pattern, block!);
  return notifications;
}

export const NotificationAssertions = {
  assertNotification,
  assertNotificationsCount,
  assertNoNotifications,
  captureNotifications,
};
