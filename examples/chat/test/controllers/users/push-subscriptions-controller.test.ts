import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { describe as autorunDescribe } from "@blazetrails/activesupport/testing/autorun";
import {
  assertChanges,
  assertDifference,
  assertNoChanges,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { Base } from "@blazetrails/activerecord";
import { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";
import { SQLite3 } from "@blazetrails/sqlite3";
import {
  fixture,
  stubDnsResolution,
  stubWebPushDnsResolution,
  useIntegrationTest,
} from "../../test-helper.ts";
import { Subscription } from "../../../app/models/push/subscription.ts";
import type { Room } from "../../../app/models/room.ts";
import { Session } from "../../../app/models/session.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const rooms = (label: string) => fixture<Room>("rooms", label);
const pushSubscriptions = (label: string) => fixture<Subscription>("push_subscriptions", label);

const slice = (record: Subscription) => ({
  endpoint: record.endpoint,
  p256dh_key: record.p256dh_key,
  auth_key: record.auth_key,
});

const newSubscriptionParams = () => ({
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  p256dh_key: "123",
  auth_key: "456",
});

describe("Users::PushSubscriptionsControllerTest", () => {
  const t = useIntegrationTest();
  const attr = (selector: string, name: string) =>
    (t().cssSelect(selector) as unknown as { first(): { get(n: string): string } })
      .first()
      .get(name);

  beforeEach(async () => {
    await t().signIn("david");
    stubWebPushDnsResolution();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("create new push subscription", async () => {
    const subscriptionParams = newSubscriptionParams();

    await t().post(t().userPushSubscriptionsUrl(), {
      params: { push_subscription: subscriptionParams },
      headers: { HTTP_USER_AGENT: "Mozilla/5.0" },
    });

    t().assertResponse(":ok");

    const last = (await (await users("david")).pushSubscriptions.last()) as Subscription;
    expect(slice(last)).toEqual(subscriptionParams);
    expect(last.user_agent).toEqual("Mozilla/5.0");
  });

  it("touch existing subscription", async () => {
    await assertNoDifference(
      async () => (await (await users("david")).pushSubscriptions.count()) as number,
      async () => {
        await assertChanges(
          async () => (await (await pushSubscriptions("david_chrome")).reload()).updated_at,
          null,
          {},
          async () => {
            await t().post(
              t().userPushSubscriptionsUrl({
                params: { push_subscription: slice(await pushSubscriptions("david_chrome")) },
              }),
            );
          },
        );
      },
    );

    t().assertResponse(":ok");
  });

  it("rejects subscription with non-permitted endpoint", async () => {
    const subscriptionParams = {
      endpoint: "https://attacker.example.com/steal",
      p256dh_key: "123",
      auth_key: "456",
    };

    await assertNoDifference(
      async () => (await Subscription.count()) as number,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: subscriptionParams },
        });
      },
    );

    t().assertResponse(":unprocessable_entity");
  });

  it("rejects subscription with endpoint resolving to a private IP", async () => {
    stubDnsResolution("169.254.169.254");
    const subscriptionParams = newSubscriptionParams();

    await assertNoDifference(
      async () => (await Subscription.count()) as number,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: subscriptionParams },
        });
      },
    );

    t().assertResponse(":unprocessable_entity");
  });

  it("re-registering a legacy invalid subscription is rejected with 422", async () => {
    const legacy = (await users("david")).pushSubscriptions.build({
      endpoint: "https://attacker.example.com/steal",
      p256dh_key: "123",
      auth_key: "456",
    });
    await legacy.saveBang({ validate: false });

    await assertNoDifference(
      async () => (await Subscription.count()) as number,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: {
            push_subscription: {
              endpoint: "https://attacker.example.com/steal",
              p256dh_key: "123",
              auth_key: "456",
            },
          },
        });
      },
    );

    t().assertResponse(":unprocessable_entity");
  });

  it("destroy a push subscription via dev mode", async () => {
    await assertDifference(
      async () => (await Subscription.count()) as number,
      -1,
      async () => {
        await t().delete(t().userPushSubscriptionUrl(await pushSubscriptions("david_chrome")));
        t().assertRedirectedTo(t().userPushSubscriptionsUrl());
      },
    );
  });

  it("a signed-out session can't register a subscription", async () => {
    await Session.deleteAll();

    await assertNoDifference(
      async () => (await Subscription.count()) as number,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: newSubscriptionParams() },
        });
      },
    );

    t().assertRedirectedTo(t().newSessionUrl());
  });

  it("a session signed out while its request is in flight doesn't register a subscription", async () => {
    vi.spyOn(Subscription.prototype, "isValid").mockImplementation(async () => {
      await Session.deleteAll();
      return true;
    });

    await assertNoDifference(
      async () => (await Subscription.count()) as number,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: newSubscriptionParams() },
        });
      },
    );

    t().assertResponse(":unauthorized");
  });

  it("a session signed out while its request is in flight doesn't keep an existing subscription alive", async () => {
    const subscription = await pushSubscriptions("david_chrome");
    vi.spyOn(Subscription.prototype, "isValid").mockImplementation(async () => {
      await Session.deleteAll();
      return true;
    });

    await assertNoChanges(
      async () => (await subscription.reload()).updated_at,
      null,
      {},
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: slice(subscription) },
        });
      },
    );

    t().assertResponse(":unauthorized");
  });

  it("pages name their session for the browser to post its subscription again in a new one", async () => {
    await t().get(t().userProfileUrl());
    expect(
      attr("[data-push-subscription-sync-url-value]", "data-push-subscription-sync-url-value"),
    ).toEqual(t().userPushSubscriptionsPath());

    await t().get(t().roomUrl(await rooms("watercooler")));
    const firstMarker = attr(
      "[data-push-subscription-sync-session-value]",
      "data-push-subscription-sync-session-value",
    );

    expect(firstMarker).toMatch(/^[0-9a-fA-F]{64}$/);
    const lastSession = (await (await users("david")).sessions.order("id").last()) as Session;
    expect(t().response.body).not.toContain(lastSession.token);

    await t().signIn("david");
    await t().get(t().roomUrl(await rooms("watercooler")));
    expect(
      attr(
        "[data-push-subscription-sync-session-value]",
        "data-push-subscription-sync-session-value",
      ),
    ).not.toEqual(firstMarker);
  });

  it("two posts of the same new subscription at once register it once", async () => {
    vi.spyOn(Subscription.prototype, "isValid").mockImplementation(async () => {
      if (!(await Subscription.isExists({ endpoint: newSubscriptionParams().endpoint }))) {
        await (
          await users("david")
        ).pushSubscriptions
          .build(newSubscriptionParams())
          .saveBang({ validate: false });
      }
      return true;
    });

    await assertDifference(
      async () =>
        await Subscription.where({
          endpoint: newSubscriptionParams().endpoint,
        }).count(),
      +1,
      async () => {
        await t().post(t().userPushSubscriptionsUrl(), {
          params: { push_subscription: newSubscriptionParams() },
        });
      },
    );

    t().assertResponse(":ok");
  });
});

describe("Users::PushSubscriptionsControllerForeignWriteTest", () => {
  // eslint-disable-next-line no-empty-pattern
  beforeAll(({}, suite) => {
    (
      autorunDescribe(suite) as unknown as { useTransactionalTests: boolean }
    ).useTransactionalTests = false;
  });

  const t = useIntegrationTest();
  let inserted = false;

  beforeEach(async () => {
    inserted = false;
    await t().signIn("david");
    stubWebPushDnsResolution();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const foreignInsert = async (params: Record<string, string>) => {
    if (!inserted) {
      const config = Base.connectionDbConfig() as unknown as {
        database: string;
        configurationHash: Record<string, unknown>;
      };
      const engine = await (
        SQLite3Adapter as unknown as { resolveEngine(c: unknown): Promise<unknown> }
      ).resolveEngine(config.configurationHash);
      const database = new SQLite3.Database(config.database, { engine } as never);
      try {
        await database.execute(
          "INSERT INTO push_subscriptions (user_id, endpoint, p256dh_key, auth_key, created_at, updated_at) " +
            "VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))",
          [(await users("david")).id, ...Object.values(params)],
        );
      } finally {
        await database.close();
      }
      inserted = true;
    }
  };

  it("a subscription another connection registers while this one validates isn't registered twice", async () => {
    const params = {
      endpoint: "https://fcm.googleapis.com/fcm/send/foreign",
      p256dh_key: "123",
      auth_key: "456",
    };
    vi.spyOn(Subscription.prototype, "isValid").mockImplementation(async () => {
      await foreignInsert(params);
      return true;
    });

    await t().post(t().userPushSubscriptionsUrl(), { params: { push_subscription: params } });

    t().assertResponse(":ok");
    expect(await Subscription.where({ endpoint: params.endpoint }).count()).toEqual(1);
  });
});
