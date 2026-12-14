import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import { Rollback } from "@blazetrails/activerecord";
import { Time } from "@blazetrails/date";
import { SecureRandom } from "@blazetrails/ruby-compat";
import {
  assertChanges,
  assertDifference,
  assertNoChanges,
} from "@blazetrails/activesupport/testing/assertions";
import { freezeTime, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { fixture, useTestCase } from "../test-helper.ts";
import { Current } from "../../app/models/current.ts";
import { Membership } from "../../app/models/membership.ts";
import { Subscription } from "../../app/models/push/subscription.ts";
import { Open } from "../../app/models/rooms/open.ts";
import { Search } from "../../app/models/search.ts";
import { User } from "../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);
const count = async (relation: { count(): Promise<unknown> }) => (await relation.count()) as number;
const createNewUser = async () =>
  (await User.createBang({
    name: "User",
    email_address: "user@example.com",
    password: "secret123456",
  })) as User;

function stubRemoteConnections(): {
  where: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
} {
  const disconnect = vi.fn(async () => {});
  const where = vi.fn(() => ({ disconnect }));
  vi.spyOn(
    ActionCable.server() as object,
    "remoteConnections" as never,
    "get" as never,
  ).mockReturnValue({ where } as never);
  return { where, disconnect };
}

describe("UserTest", () => {
  useTestCase();
  afterEach(() => {
    travelBack();
    vi.restoreAllMocks();
  });

  it("user does not prevent very long passwords", async () => {
    await (await users("david")).update({ password: "secret".repeat(50) });
    expect(await (await users("david")).isValid()).toBeTruthy();
  });

  it("a password challenge is checked whenever the password would change", async () => {
    const david = async () => (await User.find((await users("david")).id)) as User;
    expect(
      await (await david()).update({ password: "a new secret123456", passwordChallenge: "" }),
    ).toBeFalsy();
    expect(
      await (
        await david()
      ).update({ password: "a new secret123456", passwordChallenge: "not my password" }),
    ).toBeFalsy();
    expect(await (await david()).update({ name: "Dave", passwordChallenge: "" })).toBeTruthy();
    expect(
      await (
        await david()
      ).update({ password: "a new secret123456", passwordChallenge: "secret123456" }),
    ).toBeTruthy();
    expect(await (await david()).update({ password: "another secret123456" })).toBeTruthy();
  });

  it("creating users grants membership to the open rooms", async () => {
    await assertDifference(() => count(Membership), await count(Open), createNewUser);
  });

  it("memberships granted to the open rooms are like any other", async () => {
    freezeTime();
    const user = await createNewUser();

    expect(((await user.memberships.pluck("room_id")) as number[]).toSorted()).toEqual(
      ((await Open.ids()) as number[]).toSorted(),
    );
    for (const membership of await user.memberships.toArray()) {
      expect(membership.isInvolvedInMentions()).toBeTruthy();
      expect(Number(membership.created_at)).toEqual(Number(Time.current()));
      expect(Number(membership.updated_at)).toEqual(Number(Time.current()));
    }
  });

  it("deactivating a user deletes push subscriptions, searches, memberships for non-direct rooms, and changes their email address", async () => {
    const david = await users("david");
    await assertDifference(
      () => count(Membership),
      -(await count(david.memberships.withoutDirectRooms())),
      async () => {
        await assertDifference(
          () => count(Subscription),
          -(await count(david.pushSubscriptions)),
          async () => {
            await assertDifference(
              () => count(Search),
              -(await count(david.searches)),
              async () => {
                vi.spyOn(SecureRandom, "uuid").mockReturnValue(
                  "2e7de450-cf04-4fa8-9b02-ff5ab2d733e7",
                );
                await david.deactivate();
                expect((await david.reload()).email_address).toBe(
                  "david-deactivated-2e7de450-cf04-4fa8-9b02-ff5ab2d733e7@37signals.com",
                );
              },
            );
          },
        );
      },
    );
  });

  it("deactivating a user deletes their sessions", async () => {
    const david = await users("david");
    await assertChanges(
      () => count(david.sessions),
      null,
      { from: 1, to: 0 },
      () => david.deactivate(),
    );
  });

  it("changing the password signs out every session, the current one included", async () => {
    const david = await users("david");
    Current.session = await david.sessions.createBang({
      user_agent: "This device",
      ip_address: "127.0.0.1",
    });

    await assertChanges(
      () => count(david.sessions),
      null,
      { to: 0 },
      () => david.updateBang({ password: "a new secret123456" }),
    );
  });

  it("changing the password closes the account's live connections", async () => {
    const { where, disconnect } = stubRemoteConnections();

    await (await users("david")).updateBang({ password: "a new secret123456" });

    expect(where).toHaveBeenCalledExactlyOnceWith({ currentUser: await users("david") });
    expect(disconnect).toHaveBeenCalledExactlyOnceWith({ reconnect: true });
  });

  it("changing the password closes live connections even when the user is saved again before commit", async () => {
    const { where, disconnect } = stubRemoteConnections();

    await User.transaction(async () => {
      await (await users("david")).updateBang({ password: "a new secret123456" });
      await (await users("david")).updateBang({ name: "Dave" });
    });

    expect(where).toHaveBeenCalledExactlyOnceWith({ currentUser: await users("david") });
    expect(disconnect).toHaveBeenCalledExactlyOnceWith({ reconnect: true });
  });

  it("a password change that rolls back keeps every session and connection", async () => {
    const { where } = stubRemoteConnections();

    await assertNoChanges(
      async () => count((await users("david")).sessions),
      null,
      {},
      () =>
        User.transaction(async () => {
          await (await users("david")).updateBang({ password: "a new secret123456" });
          throw new Rollback();
        }),
    );
    expect(where).not.toHaveBeenCalled();
  });

  it("changing the password removes every push subscription of the user", async () => {
    expect(await (await users("david")).pushSubscriptions.isAny()).toBeTruthy();

    await (await users("david")).updateBang({ password: "a new secret123456" });

    expect(await (await (await users("david")).pushSubscriptions.reload()).toArray()).toHaveLength(
      0,
    );
    expect(await (await users("jason")).pushSubscriptions.isAny()).toBeTruthy();
  });

  it("a password change that rolls back keeps push subscriptions", async () => {
    await assertNoChanges(
      async () => count((await users("david")).pushSubscriptions),
      null,
      {},
      () =>
        User.transaction(async () => {
          await (await users("david")).updateBang({ password: "a new secret123456" });
          throw new Rollback();
        }),
    );
  });

  it("changing other details keeps every session", async () => {
    const { where } = stubRemoteConnections();
    const david = await users("david");

    await assertNoChanges(
      async () => [await count(david.sessions), await count(david.pushSubscriptions)],
      null,
      {},
      () => david.updateBang({ name: "Dave", email_address: "dave@37signals.com" }),
    );
    expect(where).not.toHaveBeenCalled();
  });
});
