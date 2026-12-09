import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Page } from "playwright";
import { ApplicationSystemTestCase } from "../application-system-test-case.ts";
import { fixture, stubDnsResolution, stubWebPushDnsResolution } from "../test-helper.ts";
import { Subscription } from "../../app/models/push/subscription.ts";
import type { Room } from "../../app/models/room.ts";
import type { User } from "../../app/models/user.ts";

const rooms = (label: string) => fixture<Room>("rooms", label);
const users = (label: string) => fixture<User>("users", label);

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/system-test";

describe("PushSubscriptionResyncTest", () => {
  let t: ApplicationSystemTestCase;
  let page: Page;

  beforeEach(async () => {
    t = new ApplicationSystemTestCase("test");
    await t.setup();
    stubWebPushDnsResolution();
    page = await t.page();
    await fakeABrowserPushSubscription();
  });

  afterEach(async () => {
    await t.teardown();
  });

  async function fakeABrowserPushSubscription(): Promise<void> {
    await page.context().addInitScript(`(() => {
      Object.defineProperty(Notification, "permission", { get: () => "granted" })
      const subscription = {
        toJSON: () => ({ endpoint: ${JSON.stringify(ENDPOINT)}, keys: { p256dh: "p256dh-key", auth: "auth-key" } }),
        unsubscribe: async () => { localStorage.setItem("unsubscribed-for-test", "true") }
      }
      navigator.serviceWorker.getRegistration = async () => ({ pushManager: { getSubscription: async () => subscription } })
    })()`);
  }

  async function changePassword(): Promise<void> {
    await page.goto(t.url("/users/me/profile"));
    await page.locator("input[name='user[password_challenge]']").fill("secret123456");
    await page.locator("input[name='user[password]']").fill("a new secret123456");
    await page.locator("input[name='user[password]']").press("Enter");
    await expect.element(page.locator(".flash", { hasText: "✓" })).toBeInTheDocument();
  }

  async function assertSubscriptionRegistered(): Promise<void> {
    await expect
      .element(page.locator("[data-controller~=push-subscription-sync]"))
      .toBeInTheDocument();
    const david = await users("david");
    await expect
      .poll(() => Subscription.isExists({ endpoint: ENDPOINT, user_id: david.id }), {
        timeout: 5_000,
      })
      .toBe(true);
  }

  const subscription = async (): Promise<Subscription> =>
    (await Subscription.findByBang({ endpoint: ENDPOINT })) as Subscription;

  it("a browser posts its subscription again once per session, so it survives a password change", async () => {
    await t.signIn(page, "david@37signals.com");
    await assertSubscriptionRegistered();
    const firstSync = Number((await subscription()).updated_at);

    await t.joinRoom(page, await rooms("hq"));
    expect(
      Number((await (await subscription()).reload()).updated_at),
      "posted again in the same session",
    ).toBe(firstSync);

    const firstId = (await subscription()).id;
    await changePassword();
    await assertSubscriptionRegistered();
    expect((await subscription()).id, "not removed and posted again by the profile page").not.toBe(
      firstId,
    );
    expect(await page.evaluate("localStorage.getItem('unsubscribed-for-test')")).toBeNull();
  });

  it("a subscription the server refuses stays in the browser", async () => {
    stubDnsResolution("169.254.169.254");

    await t.signIn(page, "david@37signals.com");
    await expect
      .poll(() => page.evaluate("localStorage.getItem('push-subscription-synced-session')"), {
        timeout: 5_000,
      })
      .toBeTruthy();
    await t.joinRoom(page, await rooms("hq"));

    expect(await Subscription.isExists({ endpoint: ENDPOINT })).toBe(false);
    expect(await page.evaluate("localStorage.getItem('unsubscribed-for-test')")).toBeNull();
  });
});
