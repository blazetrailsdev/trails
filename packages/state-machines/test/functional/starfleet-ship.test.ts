import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { StarfleetShip } from "../files/models/starfleet-ship.js";
import {
  assertAfterTransition,
  assertBeforeTransition,
  assertSmCanTransition,
  assertSmCannotTransition,
  assertSmState,
  assertSmStatePersisted,
  assertSmTransition,
  assertSmTriggersEvent,
} from "@blazetrails/state-machines/test-helper";

describe("StarfleetShipTest", () => {
  let ship: any;

  beforeEach(() => {
    ship = new StarfleetShip();
  });

  it("should be in initial states", () => {
    assertSmState(ship, "docked", { machineName: "status" });
    assertSmState(ship, "down", { machineName: "shields" });
    assertSmState(ship, "standby", { machineName: "weapons" });
  });

  it("should allow undocking", async () => {
    await assertSmTransition(ship, "undock", "impulse", { machineName: "status" });
  });

  it("should allow raising shields", async () => {
    await assertSmTransition(ship, "raise_shields", "up", { machineName: "shields" });
  });

  it("should allow arming weapons", async () => {
    await assertSmTransition(ship, "arm_weapons", "armed", { machineName: "weapons" });
  });

  it("should not allow warp when docked", async () => {
    await assertSmCannotTransition(ship, "engage_warp");
  });

  it("should allow lowering shields when up", async () => {
    await ship.raiseShieldsBang();
    await assertSmCanTransition(ship, "lower_shields", { machineName: "shields" });
  });

  it("should allow weapons targeting when armed", async () => {
    await ship.armWeaponsBang();
    await assertSmCanTransition(ship, "target_weapons", { machineName: "weapons" });
  });

  it("should have departure checklist callback", () => {
    assertBeforeTransition(StarfleetShip, { from: "docked", do: "departureChecklist" });
  });

  it("should have battle stations callback", () => {
    assertAfterTransition(StarfleetShip, { on: "red_alert", do: "soundBattleStations" });
  });

  it("should have shield power up callback", () => {
    const shieldsMachine: any = (StarfleetShip as any).stateMachine("shields");
    assertBeforeTransition(shieldsMachine, { from: "down", to: "up", do: "powerUpShields" });
  });

  it("should have weapons arming callback", () => {
    const weaponsMachine: any = (StarfleetShip as any).stateMachine("weapons");
    assertBeforeTransition(weaponsMachine, { from: "standby", do: "armWeaponsSystems" });
  });

  it("engage combat mode should trigger multiple events", async () => {
    await ship.undockBang();
    await assertSmTriggersEvent(ship, "red_alert", { machineName: "status" }, () =>
      ship.engageCombatMode(),
    );
  });

  it("engage combat mode should trigger shield events", async () => {
    await ship.undockBang();
    await assertSmTriggersEvent(ship, "raise_shields", { machineName: "shields" }, () =>
      ship.engageCombatMode(),
    );
  });

  it("engage combat mode should trigger weapons events", async () => {
    await ship.undockBang();
    await assertSmTriggersEvent(ship, "arm", { machineName: "weapons" }, () =>
      ship.engageCombatMode(),
    );
  });

  it("emergency shutdown affects all systems", async () => {
    await ship.undockBang();
    await ship.raiseShieldsBang();
    await ship.armWeaponsBang();
    assertSmState(ship, "impulse", { machineName: "status" });
    assertSmState(ship, "up", { machineName: "shields" });
    assertSmState(ship, "armed", { machineName: "weapons" });
    await ship.emergencyShutdown();
    assertSmState(ship, "emergency", { machineName: "status" });
    assertSmState(ship, "down", { machineName: "shields" });
    assertSmState(ship, "standby", { machineName: "weapons" });
  });

  it("battle sequence coordination", async () => {
    await ship.undockBang();
    await ship.beginBattleSequence();
    assertSmState(ship, "up", { machineName: "shields" });
    assertSmState(ship, "targeted", { machineName: "weapons" });
  });

  it("shield modulation self transition", async () => {
    await ship.raiseShieldsBang();
    await assertSmCanTransition(ship, "modulate", { machineName: "shields" });
    await ship.modulateBang();
    assertSmState(ship, "up", { machineName: "shields" });
  });

  it("weapons fire sequence", async () => {
    await ship.armWeaponsBang();
    await ship.targetWeaponsBang();
    await assertSmTriggersEvent(ship, ["fire", "reload"], { machineName: "weapons" }, () =>
      ship.fireAllWeapons(),
    );
  });

  it("should persist multiple machine states", async () => {
    await ship.undockBang();
    await ship.raiseShieldsBang();
    await ship.armWeaponsBang();
    await assertSmStatePersisted(ship, "impulse", "status");
    await assertSmStatePersisted(ship, "up", "shields");
    await assertSmStatePersisted(ship, "armed", "weapons");
  });

  it("warp core engagement callback executes", async () => {
    await ship.undockBang();
    const initialTemp: any = ship.warpCoreTemperature;
    await ship.engageWarpBang();
    expect(ship.warpCoreTemperature).toBeGreaterThan(initialTemp);
  });

  it("red alert callback executes", async () => {
    await ship.undockBang();
    expect(ship.redAlertTriggered).toBeFalsy();
    await ship.redAlertBang();
    expect(ship.redAlertTriggered, "Expected red alert to be triggered").toBeTruthy();
  });
});
