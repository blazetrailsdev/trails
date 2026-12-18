import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture, stubWebPushDnsResolution } from "../test-helper.ts";
import { Subscription } from "../../app/models/push/subscription.ts";
import type { Room } from "../../app/models/room.ts";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/bell-test";

describe("NotificationBellTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    stubWebPushDnsResolution();
    page = await t.page();
    await page.context().addInitScript(`(() => {
      let subscription = null
      Object.defineProperty(Notification, "permission", { get: () => "granted" })
      PushManager.prototype.getSubscription = async () => subscription
      PushManager.prototype.subscribe = async () => subscription = {
        toJSON: () => ({ endpoint: ${JSON.stringify(ENDPOINT)}, keys: { p256dh: "p256dh-key", auth: "auth-key" } }),
        unsubscribe: async () => {}
      }
    })()`);
  });

  afterEach(async () => {
    await t.teardown();
  });

  it("clicking the bell subscribes to notifications and lets the room's involvement change", async () => {
    await t.signIn(page, "david@37signals.com");
    await t.joinRoom(page, await fixture<Room>("rooms", "designers"));
    const bell = page.locator("[data-notifications-target=bell].btn--pulsing");
    await expect.element(bell).toBeInTheDocument();

    await bell.click();

    await expect.element(page.locator(".btn--pulsing")).not.toBeInTheDocument();
    const involvement = page.locator("turbo-frame[id^=involvement] [role=checkbox]");
    await expect.element(involvement).toBeInTheDocument();
    await expect.poll(() => Subscription.isExists({ endpoint: ENDPOINT })).toBe(true);

    const label = await involvement.innerText();
    await involvement.click();
    await expect.poll(() => involvement.innerText()).not.toBe(label);
  });
});
