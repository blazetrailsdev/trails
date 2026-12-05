import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionCable } from "@blazetrails/actioncable";
import { Rollback } from "@blazetrails/activerecord";
import { Time } from "@blazetrails/date";
import { SecureRandom } from "@blazetrails/ruby-compat";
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
    expect(await (await users("david")).isValid()).toBe(true);
  });

  it("a password challenge is checked whenever the password would change", async () => {
    const david = async () => (await User.find((await users("david")).id)) as User;
    expect(
      await (await david()).update({ password: "a new secret123456", passwordChallenge: "" }),
    ).toBe(false);
    expect(
      await (
        await david()
      ).update({ password: "a new secret123456", passwordChallenge: "not my password" }),
    ).toBe(false);
    expect(await (await david()).update({ name: "Dave", passwordChallenge: "" })).toBe(true);
    expect(
      await (
        await david()
      ).update({ password: "a new secret123456", passwordChallenge: "secret123456" }),
    ).toBe(true);
    expect(await (await david()).update({ password: "another secret123456" })).toBe(true);
  });

  it("creating users grants membership to the open rooms", async () => {
    const before = await count(Membership);
    const opens = await count(Open);
    await createNewUser();
    expect(await count(Membership)).toBe(before + opens);
  });

  it("memberships granted to the open rooms are like any other", async () => {
    freezeTime();
    const user = await createNewUser();

    expect(((await user.memberships.pluck("room_id")) as number[]).toSorted()).toEqual(
      ((await Open.ids()) as number[]).toSorted(),
    );
    for (const membership of await user.memberships.toArray()) {
      expect(membership.isInvolvedInMentions()).toBe(true);
      expect(Number(membership.created_at)).toEqual(Number(Time.current()));
      expect(Number(membership.updated_at)).toEqual(Number(Time.current()));
    }
  });

  it("deactivating a user deletes push subscriptions, searches, memberships for non-direct rooms, and changes their email address", async () => {
    const david = await users("david");
    const memberships = await count(Membership);
    const nonDirect = await count(david.memberships.withoutDirectRooms());
    const subscriptions = await count(Subscription);
    const davidSubscriptions = await count(david.pushSubscriptions);
    const searches = await count(Search);
    const davidSearches = await count(david.searches);

    vi.spyOn(SecureRandom, "uuid").mockReturnValue("2e7de450-cf04-4fa8-9b02-ff5ab2d733e7");
    await david.deactivate();
    expect((await david.reload()).email_address).toBe(
      "david-deactivated-2e7de450-cf04-4fa8-9b02-ff5ab2d733e7@37signals.com",
    );

    expect(await count(Search)).toBe(searches - davidSearches);
    expect(await count(Subscription)).toBe(subscriptions - davidSubscriptions);
    expect(await count(Membership)).toBe(memberships - nonDirect);
  });

  it("deactivating a user deletes their sessions", async () => {
    const david = await users("david");
    expect(await count(david.sessions)).toBe(1);
    await david.deactivate();
    expect(await count(david.sessions)).toBe(0);
  });

  it("changing the password signs out every session, the current one included", async () => {
    const david = await users("david");
    Current.session = await david.sessions.createBang({
      user_agent: "This device",
      ip_address: "127.0.0.1",
    });

    expect(await count(david.sessions)).not.toBe(0);
    await david.updateBang({ password: "a new secret123456" });
    expect(await count(david.sessions)).toBe(0);
  });

  it("changing the password closes the account's live connections", async () => {
    const { where, disconnect } = stubRemoteConnections();

    await (await users("david")).updateBang({ password: "a new secret123456" });

    expect(where).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledWith({ currentUser: await users("david") });
    expect(disconnect).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledWith({ reconnect: true });
  });

  it("changing the password closes live connections even when the user is saved again before commit", async () => {
    const { where, disconnect } = stubRemoteConnections();

    await User.transaction(async () => {
      await (await users("david")).updateBang({ password: "a new secret123456" });
      await (await users("david")).updateBang({ name: "Dave" });
    });

    expect(where).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledWith({ currentUser: await users("david") });
    expect(disconnect).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledWith({ reconnect: true });
  });

  it("a password change that rolls back keeps every session and connection", async () => {
    const { where } = stubRemoteConnections();
    const before = await count((await users("david")).sessions);

    await User.transaction(async () => {
      await (await users("david")).updateBang({ password: "a new secret123456" });
      throw new Rollback();
    });

    expect(await count((await users("david")).sessions)).toBe(before);
    expect(where).not.toHaveBeenCalled();
  });

  it("changing the password removes every push subscription of the user", async () => {
    expect(await (await users("david")).pushSubscriptions.isAny()).toBe(true);

    await (await users("david")).updateBang({ password: "a new secret123456" });

    expect(await (await (await users("david")).pushSubscriptions.reload()).toArray()).toEqual([]);
    expect(await (await users("jason")).pushSubscriptions.isAny()).toBe(true);
  });

  it("a password change that rolls back keeps push subscriptions", async () => {
    const before = await count((await users("david")).pushSubscriptions);

    await User.transaction(async () => {
      await (await users("david")).updateBang({ password: "a new secret123456" });
      throw new Rollback();
    });

    expect(await count((await users("david")).pushSubscriptions)).toBe(before);
  });

  it("changing other details keeps every session", async () => {
    const { where } = stubRemoteConnections();
    const david = await users("david");
    const before = [await count(david.sessions), await count(david.pushSubscriptions)];

    await david.updateBang({ name: "Dave", email_address: "dave@37signals.com" });

    expect([await count(david.sessions), await count(david.pushSubscriptions)]).toEqual(before);
    expect(where).not.toHaveBeenCalled();
  });
});
