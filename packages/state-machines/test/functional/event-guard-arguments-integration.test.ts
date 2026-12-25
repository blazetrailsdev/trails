import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { RmnsAtlasMonkey, StarfleetShip } from "../files/models/starfleet-ship.js";
import {
  assertSmCanTransition,
  assertSmCannotTransition,
  assertSmState,
} from "@blazetrails/state-machines/test-helper";

describe("EventGuardArgumentsIntegrationTest", () => {
  let ship: any;

  beforeEach(() => {
    ship = new RmnsAtlasMonkey();
  });

  it("event arguments allow emergency override in guards", async () => {
    await ship.undock();
    ship.warpCoreTemperature = 1500;
    await assertSmCanTransition(ship, "engage_warp", { machineName: "status" });
    expect(await ship.engageWarp()).toBeTruthy();
    assertSmState(ship, "warp", { machineName: "status" });
    await ship.dropToImpulse();
    assertSmState(ship, "impulse", { machineName: "status" });
    ship.warpCoreTemperature = 2000;
    await assertSmCannotTransition(ship, "engage_warp", { machineName: "status" });
    expect(await ship.engageWarp()).toBeFalsy();
    assertSmState(ship, "impulse", { machineName: "status" });
    expect(await ship.engageWarp("emergency_override")).toBeTruthy();
    assertSmState(ship, "warp", { machineName: "status" });
  });

  it("event arguments support conditional logic in guards", async () => {
    await ship.armWeapons();
    await ship.targetWeapons();
    expect(await ship.fireAtTargetWeapons("asteroid")).toBeTruthy();
    assertSmState(ship, "firing", { machineName: "weapons" });
    await ship.reloadWeapons();
    await ship.targetWeapons();
    expect(await ship.fireAtTargetWeapons("enemy_ship")).toBeFalsy();
    assertSmState(ship, "targeted", { machineName: "weapons" });
    await ship.raiseShields();
    expect(await ship.fireAtTargetWeapons("enemy_ship")).toBeTruthy();
    assertSmState(ship, "firing", { machineName: "weapons" });
    await ship.reloadWeapons();
    await ship.targetWeapons();
    expect(await ship.fireAtTargetWeapons("photon_torpedo")).toBeFalsy();
    assertSmState(ship, "targeted", { machineName: "weapons" });
    expect(await ship.fireAtTargetWeapons("photon_torpedo", "full_spread")).toBeTruthy();
    assertSmState(ship, "firing", { machineName: "weapons" });
  });

  it("backward compatibility with existing guards", async () => {
    const originalShip: any = new StarfleetShip();
    await originalShip.undock();
    originalShip.warpCoreTemperature = 1500;
    await assertSmCanTransition(originalShip, "engage_warp", { machineName: "status" });
    expect(await originalShip.engageWarp()).toBeTruthy();
    assertSmState(originalShip, "warp", { machineName: "status" });
    await originalShip.dropToImpulse();
    originalShip.warpCoreTemperature = 2000;
    await assertSmCannotTransition(originalShip, "engage_warp", { machineName: "status" });
    expect(await originalShip.engageWarp()).toBeFalsy();
    assertSmState(originalShip, "impulse", { machineName: "status" });
  });

  it("mixed guard types with and without event arguments", async () => {
    await ship.undock();
    ship.warpCoreTemperature = 1500;
    expect(await ship.emergencyWarp()).toBeTruthy();
    assertSmState(ship, "warp", { machineName: "status" });
    await ship.dropToImpulse();
    ship.warpCoreTemperature = 2000;
    ship.captainOnBridge = true;
    expect(await ship.emergencyWarp()).toBeTruthy();
    assertSmState(ship, "warp", { machineName: "status" });
    await ship.dropToImpulse();
    ship.captainOnBridge = false;
    expect(await ship.emergencyWarp("wrong-code")).toBeFalsy();
    assertSmState(ship, "impulse", { machineName: "status" });
    expect(await ship.emergencyWarp("omega-3-7", "confirmed")).toBeTruthy();
    assertSmState(ship, "warp", { machineName: "status" });
  });
});
