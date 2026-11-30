import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seconds } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { fixture, loadFixtures } from "../test-helper.ts";
import { Membership } from "../../app/models/membership.ts";
import { CONNECTION_TTL } from "../../app/models/membership/connectable.ts";

const pastTtl = () => CONNECTION_TTL.fromNow().plus(seconds(1));

describe("MembershipTest", () => {
  let membership: Membership;

  beforeEach(async () => {
    await loadFixtures();
    membership = await fixture<Membership>("memberships", "david_watercooler");
  });
  afterEach(() => travelBack());

  it("connected scope", async () => {
    await membership.connected();
    expect(await Membership.connected().isExists(membership.id)).toBe(true);

    await membership.disconnected();
    expect(await Membership.connected().isExists(membership.id)).toBe(false);

    travelTo(pastTtl());
    expect(await Membership.connected().isExists(membership.id)).toBe(false);
  });

  it("disconnected scope", async () => {
    await membership.disconnected();
    expect(await Membership.disconnected().isExists(membership.id)).toBe(true);

    await membership.connected();
    expect(await Membership.disconnected().isExists(membership.id)).toBe(false);

    travelTo(pastTtl());
    expect(await Membership.disconnected().isExists(membership.id)).toBe(true);
  });

  it("connected? is false when connection is stale", async () => {
    await membership.connected();
    travelTo(pastTtl());
    expect(membership.isConnected()).toBe(false);
  });

  it("connecting", async () => {
    await membership.connected();
    expect(membership.isConnected()).toBe(true);
    expect(membership.connections).toBe(1);

    await membership.connected();
    expect(membership.connections).toBe(2);
  });

  it("connecting resets stale connection count", async () => {
    for (let i = 0; i < 2; i++) await membership.connected();
    expect(membership.connections).toBe(2);

    travelTo(pastTtl());
    await membership.connected();
    expect(membership.connections).toBe(1);
  });

  it("disconnecting", async () => {
    for (let i = 0; i < 2; i++) await membership.connected();

    await membership.disconnected();
    expect(membership.isConnected()).toBe(true);
    expect(membership.connections).toBe(1);

    await membership.disconnected();
    expect(membership.isConnected()).toBe(false);
    expect(membership.connections).toBe(0);
  });

  it("disconnecting resets stale connection count", async () => {
    for (let i = 0; i < 2; i++) await membership.connected();
    expect(membership.connections).toBe(2);

    travelTo(pastTtl());
    await membership.disconnected();
    expect(membership.connections).toBe(0);
  });

  it("refreshing the connection", async () => {
    await membership.connected();

    travelTo(pastTtl());
    expect(membership.isConnected()).toBe(false);

    await membership.refreshConnection();
    expect(membership.isConnected()).toBe(true);
  });

  it("removing a membership resets the user's connections", async () => {
    const user = await membership.user;
    const resetRemoteConnections = vi
      .spyOn(user, "resetRemoteConnections")
      .mockResolvedValue(undefined);

    await membership.destroy();
    expect(resetRemoteConnections).toHaveBeenCalledOnce();
  });
});
