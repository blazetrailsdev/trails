import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { isPresent } from "@blazetrails/activesupport";
import { ActionCable } from "@blazetrails/actioncable";
import { fixture, useIntegrationTest } from "../test-helper.ts";
import type { Subscription } from "../../app/models/push/subscription.ts";
import { Session } from "../../app/models/session.ts";
import { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const pushSubscriptions = (label: string) => fixture<Subscription>("push_subscriptions", label);

const ALLOWED_BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15";
const DISALLOWED_BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/114.0";

describe("SessionsControllerTest", () => {
  const t = useIntegrationTest();
  const sessionToken = async () =>
    await (
      t().parsedCookies() as unknown as { signed: { get(k: string): Promise<unknown> } }
    ).signed.get("session_token");
  const lastSession = async () => (await (await users("david")).sessions.last()) as Session;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("new", async () => {
    await t().get(t().newSessionUrl());
    t().assertResponse(":success");
  });

  it("new redirects to first run when no users exist", async () => {
    await User.destroyAll();

    await t().get(t().newSessionUrl());

    t().assertRedirectedTo(t().firstRunUrl());
  });

  it("new denied with incompatible browser", async () => {
    await t().get(t().newSessionUrl(), { env: { HTTP_USER_AGENT: DISALLOWED_BROWSER } });
    t().assertSelect("h1", /Upgrade to a supported web browser/);
  });

  it("new allowed with compatible browser", async () => {
    await t().get(t().newSessionUrl(), { env: { HTTP_USER_AGENT: ALLOWED_BROWSER } });
    t().assertSelect("h1", { text: /Upgrade to a supported web browser/, count: 0 });
  });

  it("create with valid credentials", async () => {
    await assertDifference(
      async () => (await Session.count()) as number,
      +1,
      async () => {
        await t().post(t().sessionUrl(), {
          params: { email_address: "david@37signals.com", password: "secret123456" },
        });
      },
    );

    t().assertRedirectedTo(t().rootUrl());
    expect(await sessionToken()).toBeTruthy();
  });

  it("create is refused when the password changes after it was checked", async () => {
    const user = (await User.find((await users("david")).id)) as User;
    await ((await User.find(user.id)) as User).updateBang({ password: "a new secret123456" });
    vi.spyOn(User, "authenticateBy").mockResolvedValue(user);

    await assertNoDifference(
      async () => (await Session.count()) as number,
      async () => {
        await t().post(t().sessionUrl(), {
          params: { email_address: "david@37signals.com", password: "secret123456" },
        });
      },
    );

    t().assertResponse(":unauthorized");
    expect(await sessionToken()).toBeUndefined();
  });

  it("create with invalid credentials", async () => {
    await t().post(t().sessionUrl(), {
      params: { email_address: "david@37signals.com", password: "wrong" },
    });

    t().assertResponse(":unauthorized");
    expect(await sessionToken()).toBeUndefined();
  });

  it("destroy", async () => {
    await t().signIn("david");
    const session = await lastSession();

    await assertDifference(
      async () => (await Session.count()) as number,
      -1,
      async () => {
        await t().delete(t().sessionUrl());
      },
    );

    t().assertRedirectedTo(t().rootUrl());
    expect(isPresent(t().cookies.get("session_token"))).toBe(false);
    expect(await Session.findBy({ id: session.id })).toBeNull();
  });

  it("destroy closes the signed-out user's live connections", async () => {
    await t().signIn("david");

    const disconnect = vi.fn(async () => {});
    const where = vi.fn(() => ({ disconnect }));
    vi.spyOn(
      ActionCable.server() as object,
      "remoteConnections" as never,
      "get" as never,
    ).mockReturnValue({ where } as never);

    await t().delete(t().sessionUrl());

    expect(where).toHaveBeenCalledTimes(1);
    expect((where.mock.calls[0] as unknown as [{ currentUser: User }])[0].currentUser.id).toEqual(
      (await users("david")).id,
    );
    expect(disconnect).toHaveBeenCalledWith({ reconnect: true });
    t().assertRedirectedTo(t().rootUrl());
  });

  it("destroy still signs out when the realtime service is unreachable", async () => {
    await t().signIn("david");
    const session = await lastSession();
    vi.spyOn(
      ActionCable.server() as object,
      "remoteConnections" as never,
      "get" as never,
    ).mockImplementation(() => {
      throw new Error("cable down");
    });

    await t().delete(t().sessionUrl());

    t().assertRedirectedTo(t().rootUrl());
    expect(isPresent(t().cookies.get("session_token"))).toBe(false);
    expect(await Session.findBy({ id: session.id })).toBeNull();
  });

  it("destroy removes the push subscription for the device", async () => {
    await t().signIn("david");

    await assertDifference(
      async () => (await (await users("david")).pushSubscriptions.count()) as number,
      -1,
      async () => {
        await t().delete(t().sessionUrl(), {
          params: {
            push_subscription_endpoint: (await pushSubscriptions("david_chrome")).endpoint,
          },
        });
      },
    );

    t().assertRedirectedTo(t().rootUrl());
    expect(isPresent(t().cookies.get("session_token"))).toBe(false);
  });
});
