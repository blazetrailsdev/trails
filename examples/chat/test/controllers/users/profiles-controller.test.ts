import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertChanges,
  assertNoChanges,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { ActionCable } from "@blazetrails/actioncable";
import { Engine, Password } from "@blazetrails/bcrypt";
import {
  fixture,
  fixtureFileUpload,
  stubWebPushDnsResolution,
  useIntegrationTest,
} from "../../test-helper.ts";
import { ProfilesController } from "../../../app/controllers/users/profiles-controller.ts";
import { Subscription } from "../../../app/models/push/subscription.ts";
import { Session } from "../../../app/models/session.ts";
import { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const pushSubscriptions = (label: string) => fixture<Subscription>("push_subscriptions", label);

type IntegrationSession = {
  post(path: string, options?: unknown): Promise<unknown>;
  get(path: string, options?: unknown): Promise<unknown>;
  assertResponse(type: string): void;
  assertRedirectedTo(url: string): void;
  cookies: { get(k: string): unknown; set(k: string, v: unknown): void };
};

describe("Users::ProfilesControllerTest", () => {
  const t = useIntegrationTest();
  const flash = async (key: string) =>
    (await (t() as unknown as { flash(): Promise<{ get(k: string): unknown }> }).flash()).get(key);
  const openSession = () => t().openSession() as unknown as IntegrationSession;

  const stubRemoteConnections = () => {
    const disconnect = vi.fn(async () => {});
    const where = vi.fn(() => ({ disconnect }));
    const remoteConnections = vi
      .spyOn(ActionCable.server() as object, "remoteConnections" as never, "get" as never)
      .mockReturnValue({ where } as never);
    return { where, disconnect, remoteConnections };
  };

  const expectRemoteConnectionsClosed = async ({
    where,
    disconnect,
  }: ReturnType<typeof stubRemoteConnections>) => {
    expect(where).toHaveBeenCalledTimes(1);
    expect((where.mock.calls[0] as unknown as [{ currentUser: User }])[0].currentUser.id).toEqual(
      (await users("david")).id,
    );
    expect(disconnect).toHaveBeenCalledWith({ reconnect: true });
  };

  const expectRemoteConnectionsNever = () =>
    vi.spyOn(ActionCable.server() as object, "remoteConnections" as never, "get" as never);

  const authenticates = async (password: string) =>
    Boolean(
      await (
        (await (await users("david")).reload()) as unknown as {
          authenticate(p: string): Promise<unknown>;
        }
      ).authenticate(password),
    );

  const assertPasswordChangeRefused = async (alert: string, params: Record<string, unknown>) => {
    const otherDevice = openSession();
    await otherDevice.post(t().sessionUrl(), {
      params: { email_address: (await users("david")).email_address, password: "secret123456" },
    });
    const remoteConnections = expectRemoteConnectionsNever();

    await assertNoChanges(
      async () => [await Session.count(), await Subscription.count()],
      null,
      {},
      async () => {
        await t().put(t().userProfileUrl(), { params });
      },
    );

    expect(remoteConnections).not.toHaveBeenCalled();
    t().assertRedirectedTo(t().userProfileUrl());
    expect(await flash("alert")).toEqual(alert);
    expect(await authenticates("secret123456")).toBe(true);
    expect((await users("david")).name).toEqual("David");
    await otherDevice.get(t().userProfileUrl());
    otherDevice.assertResponse(":success");
  };

  beforeEach(async () => {
    await t().signIn("david");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("show", async () => {
    await t().get(t().userProfileUrl());

    t().assertResponse(":success");
  });

  it("show includes install instructions for Edge", async () => {
    await t().get(t().userProfileUrl(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36 Edge/18.18363",
      },
    });

    t().assertResponse(":success");
    t().assertSelect(".pwa__instructions img[src*='install-edge']");
  });

  it("update", async () => {
    await t().put(t().userProfileUrl(), { params: { user: { name: "John Doe", bio: "Acrobat" } } });

    t().assertRedirectedTo(t().userProfileUrl());
    expect((await (await users("david")).reload()).name).toEqual("John Doe");
    expect((await users("david")).bio).toEqual("Acrobat");
    expect((await users("david")).email_address).toEqual("david@37signals.com");
  });

  it("changing the password signs out the account's other devices but not this browser", async () => {
    const otherDevice = openSession();
    await otherDevice.post(t().sessionUrl(), {
      params: { email_address: (await users("david")).email_address, password: "secret123456" },
    });
    await otherDevice.get(t().userProfileUrl());
    otherDevice.assertResponse(":success");

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });
    t().assertRedirectedTo(t().userProfileUrl());

    await otherDevice.get(t().userProfileUrl());
    otherDevice.assertRedirectedTo(t().newSessionUrl());
    await t().get(t().userProfileUrl());
    t().assertResponse(":success");
    expect(await (await users("david")).sessions.count()).toEqual(1);
  });

  it("changing the password signs this browser out when it changes again before its new session starts", async () => {
    vi.spyOn(User, "uncached").mockResolvedValue(
      Password.create("someone else's secret", { cost: Engine.MIN_COST }),
    );

    await assertChanges(
      async () => await (await users("david")).sessions.count(),
      null,
      { to: 0 },
      async () => {
        await t().put(t().userProfileUrl(), {
          params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
        });
      },
    );

    t().assertRedirectedTo(t().newSessionUrl());
  });

  it("changing the password gives this browser a new session, so a copy of its cookie stops working", async () => {
    const copiedCookie = t().cookies.get("session_token");

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });
    expect(t().cookies.get("session_token")).not.toEqual(copiedCookie);

    const copy = openSession();
    copy.cookies.set("session_token", copiedCookie);
    await copy.get(t().userProfileUrl());
    copy.assertRedirectedTo(t().newSessionUrl());
  });

  it("changing the password along with the avatar still signs this browser back in and closes live connections", async () => {
    const stub = stubRemoteConnections();

    await t().put(t().userProfileUrl(), {
      params: {
        user: {
          password: "a new secret123456",
          password_challenge: "secret123456",
          avatar: fixtureFileUpload("moon.jpg", "image/jpeg"),
        },
      },
    });
    t().assertRedirectedTo(t().userProfileUrl());
    await expectRemoteConnectionsClosed(stub);
    const avatar = (await (await users("david")).reload()).avatar;
    await avatar.load();
    expect(avatar.isAttached()).toBe(true);

    await t().get(t().userProfileUrl());
    t().assertResponse(":success");
  });

  it("changing the password closes the account's live connections", async () => {
    const stub = stubRemoteConnections();

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });

    await expectRemoteConnectionsClosed(stub);
    t().assertRedirectedTo(t().userProfileUrl());
  });

  it("changing the password still signs out other sessions when the realtime service is unreachable", async () => {
    const otherSession = (await (await users("david")).sessions.first()) as Session;
    vi.spyOn(
      ActionCable.server() as object,
      "remoteConnections" as never,
      "get" as never,
    ).mockImplementation(() => {
      throw new Error("cable down");
    });

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });

    t().assertRedirectedTo(t().userProfileUrl());
    expect(await Session.isExists(otherSession.id)).toBe(false);
  });

  it("updating the profile without a new password leaves other sessions signed in", async () => {
    const remoteConnections = expectRemoteConnectionsNever();

    await assertNoDifference(
      async () => (await (await users("david")).sessions.count()) as number,
      async () => {
        await t().put(t().userProfileUrl(), { params: { user: { name: "David", password: "" } } });
      },
    );

    expect(remoteConnections).not.toHaveBeenCalled();
    t().assertRedirectedTo(t().userProfileUrl());
  });

  it("changing the password with the current one", async () => {
    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });

    t().assertRedirectedTo(t().userProfileUrl());
    expect(await flash("notice")).toEqual("✓");
    expect(await authenticates("a new secret123456")).toBe(true);
  });

  it("changing the password without the current one changes nothing", async () => {
    await assertPasswordChangeRefused("Enter your current password to change it.", {
      user: { name: "Someone else", password: "a new secret123456" },
    });
  });

  it("changing the password with a wrong current one changes nothing", async () => {
    await assertPasswordChangeRefused("That isn't your current password.", {
      user: {
        name: "Someone else",
        password: "a new secret123456",
        password_challenge: "not my password",
      },
    });
  });

  it("a new password needs the current one however the form spells it", async () => {
    await assertPasswordChangeRefused("Enter your current password to change it.", {
      user: { name: "Someone else", "password(1)": "a new secret123456" },
    });
  });

  it("editing the profile with an empty current password doesn't need it", async () => {
    await t().put(t().userProfileUrl(), {
      params: { user: { name: "Dave", password: "", password_challenge: "" } },
    });

    t().assertRedirectedTo(t().userProfileUrl());
    expect((await (await users("david")).reload()).name).toEqual("Dave");
  });

  it("editing the profile without changing the password doesn't need the current one", async () => {
    await t().put(t().userProfileUrl(), {
      params: { user: { name: "Dave", bio: "Acrobat", password: "" } },
    });

    t().assertRedirectedTo(t().userProfileUrl());
    expect((await (await users("david")).reload()).name).toEqual("Dave");
    expect(await authenticates("secret123456")).toBe(true);
  });

  it("attempts to change the password are rate limited like signing in", async () => {
    vi.spyOn(
      (ProfilesController as unknown as { cacheStore: { increment(...a: unknown[]): unknown } })
        .cacheStore,
      "increment",
    ).mockReturnValue(11);

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });
    t().assertRedirectedTo(t().userProfileUrl());
    expect(await flash("alert")).toEqual("Too many attempts. Try again in a few minutes.");
    expect(await authenticates("secret123456")).toBe(true);

    await t().put(t().userProfileUrl(), { params: { user: { password: "a new secret123456" } } });
    expect(await flash("alert")).toEqual("Enter your current password to change it.");

    await t().put(t().userProfileUrl(), { params: { user: { name: "Dave" } } });
    expect((await (await users("david")).reload()).name).toEqual("Dave");
  });

  it("any current password sent counts toward the rate limit, however blank it looks", async () => {
    vi.spyOn(
      (ProfilesController as unknown as { cacheStore: { increment(...a: unknown[]): unknown } })
        .cacheStore,
      "increment",
    ).mockReturnValue(11);

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: " " } },
    });
    expect(await flash("alert")).toEqual("Too many attempts. Try again in a few minutes.");
  });

  it("a current password that isn't text is no current password", async () => {
    for (const challenge of [false, [], {}, 0]) {
      await t().put(t().userProfileUrl(), {
        params: { user: { password: "a new secret123456", password_challenge: challenge } },
        as: ":json",
      });

      t().assertRedirectedTo(t().userProfileUrl());
      expect(await flash("alert")).toEqual("Enter your current password to change it.");
      expect(await authenticates("secret123456")).toBe(true);
    }
  });

  it("changing the password removes the other devices' push subscriptions, and this browser can register its own again", async () => {
    stubWebPushDnsResolution();
    const subscription = await pushSubscriptions("david_chrome");
    const endpoint = {
      endpoint: subscription.endpoint,
      p256dh_key: subscription.p256dh_key,
      auth_key: subscription.auth_key,
    };

    await t().put(t().userProfileUrl(), {
      params: { user: { password: "a new secret123456", password_challenge: "secret123456" } },
    });
    expect(await (await users("david")).pushSubscriptions.isEmpty()).toBe(true);

    await t().post(t().userPushSubscriptionsUrl(), { params: { push_subscription: endpoint } });
    t().assertResponse(":ok");
    expect(await (await users("david")).pushSubscriptions.pluck("endpoint")).toEqual([
      endpoint.endpoint,
    ]);
  });

  it("updates are limited to the current user", async () => {
    await t().put(t().userProfileUrl(await users("jason")), {
      params: { user: { name: "John Doe" } },
    });

    expect((await (await users("jason")).reload()).name).toEqual("Jason");
  });
});
