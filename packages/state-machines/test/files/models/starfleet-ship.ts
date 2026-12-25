import { ModelBase } from "./model-base.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class StarfleetShip extends ModelBase {
  warpCoreTemperature: any = null;
  shieldStrength: any = null;
  crewCount: any = null;
  captainOnBridge: any = null;
  redAlertTriggered: any = null;
  emergencyProtocolsActive: any = null;
  dockingSequenceComplete: any = null;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("status", { initial: "docked" }, (machine: any) => {
      machine.beforeTransition({ docked: machine.any, do: "departureChecklist" });
      machine.beforeTransition({ from: machine.any, to: "warp", do: "engageWarpCore" });
      machine.afterTransition({ on: "red_alert", do: "soundBattleStations" });
      machine.afterTransition({ on: "all_clear", do: "standDownAlert" });
      machine.afterTransition({ from: machine.any, to: "docked", do: "shutdownWarpCore" });
      machine.event("undock", (event: any) => event.transition({ docked: "impulse" }));
      machine.event("engage_warp", (event: any) =>
        event.transition({ impulse: "warp" }, { if: "isWarpCoreStable" }),
      );
      machine.event("drop_to_impulse", (event: any) => event.transition({ warp: "impulse" }));
      machine.event("dock", (event: any) => event.transition({ impulse: "docked" }));
      machine.event("red_alert", (event: any) =>
        event.transition({ from: ["impulse", "warp"], to: "battle_stations" }),
      );
      machine.event("all_clear", (event: any) => event.transition({ battle_stations: "impulse" }));
      machine.event("emergency_stop", (event: any) =>
        event.transition({ from: ["warp", "impulse"], to: "emergency" }),
      );
    });
    (this as any).stateMachine("shields", { initial: "down" }, (machine: any) => {
      machine.beforeTransition({ down: "up", do: "powerUpShields" });
      machine.afterTransition({ up: "down", do: "reroutePower" });
      machine.afterTransition({ on: "modulate", do: "adjustFrequency" });
      machine.event("raise_shields", (event: any) => event.transition({ down: "up" }));
      machine.event("lower_shields", (event: any) => event.transition({ up: "down" }));
      machine.event("modulate", (event: any) => event.transition({ up: "up" }));
      machine.event("overload", (event: any) => event.transition({ up: "down" }));
    });
    (this as any).stateMachine(
      "weapons",
      { initial: "standby", namespace: "weapons" },
      (machine: any) => {
        machine.beforeTransition({ standby: machine.any, do: "armWeaponsSystems" });
        machine.afterTransition({ on: "fire", do: "logWeaponsDischarge" });
        machine.afterTransition({ on: "target", do: "lockOntoTarget" });
        machine.event("arm", (event: any) => event.transition({ standby: "armed" }));
        machine.event("target", (event: any) => event.transition({ armed: "targeted" }));
        machine.event("fire", (event: any) => event.transition({ targeted: "firing" }));
        machine.event("reload", (event: any) => event.transition({ firing: "armed" }));
        machine.event("stand_down", (event: any) =>
          event.transition({ from: ["armed", "targeted", "firing"], to: "standby" }),
        );
      },
    );
  }
  constructor(attributes: any = {}) {
    super();
    Object.assign(this, {
      warpCoreTemperature: 1000,
      shieldStrength: 100,
      crewCount: 430,
      captainOnBridge: true,
      redAlertTriggered: false,
      emergencyProtocolsActive: false,
      dockingSequenceComplete: false,
      ...attributes,
    });
    this.initializeStateMachines();
  }
  async engageCombatMode() {
    await this.redAlertBang();
    await this.raiseShieldsBang();
    return this.armWeaponsBang();
  }
  async emergencyShutdown() {
    await this.emergencyStopBang();
    await this.lowerShieldsBang();
    return this.standDownWeaponsBang();
  }
  async beginBattleSequence() {
    if (this.isShieldsDown() || this.isWeaponsStandby()) {
      await this.raiseShieldsBang();
      await this.armWeaponsBang();
    }
    return this.targetWeaponsBang();
  }
  isShieldsDown() {
    return this.shieldsName === "down";
  }
  async fireAllWeapons() {
    if (this.isWeaponsTargeted()) {
      await this.fireWeaponsBang();
    }
    if (this.isWeaponsFiring()) {
      return this.reloadWeaponsBang();
    }
  }
  departureChecklist() {}
  engageWarpCore() {
    return (this.warpCoreTemperature += 500);
  }
  shutdownWarpCore() {
    return (this.warpCoreTemperature = 1000);
  }
  soundBattleStations() {
    return (this.redAlertTriggered = true);
  }
  standDownAlert() {
    return (this.redAlertTriggered = false);
  }
  powerUpShields() {}
  reroutePower() {}
  adjustFrequency() {}
  armWeaponsSystems() {}
  logWeaponsDischarge() {}
  lockOntoTarget() {}
  isWarpCoreStable() {
    return this.warpCoreTemperature < 1800;
  }
}

export class RmnsAtlasMonkey extends StarfleetShip {
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("status", (machine: any) => {
      machine.event("engage_warp", (event: any) =>
        event.transition(
          { impulse: "warp" },
          {
            if: (ship: any, ...args: any[]) =>
              ship.isWarpCoreStable() || args.includes("emergency_override"),
          },
        ),
      );
      machine.event("emergency_warp", (event: any) => {
        event.transition(
          { impulse: "warp" },
          {
            if: (_ship: any, ...args: any[]) =>
              args.length >= 2 && args[0] === "omega-3-7" && args[1] === "confirmed",
          },
        );
        event.transition({ impulse: "warp" }, { if: "isWarpCoreStable" });
        event.transition({ impulse: "warp" }, { if: (ship: any) => ship.captainOnBridge });
      });
    });
    (this as any).stateMachine("weapons", (machine: any) =>
      machine.event("fire_at_target", (event: any) =>
        event.transition(
          { targeted: "firing" },
          {
            if: (ship: any, targetType: any, ...args: any[]) => {
              switch (targetType) {
                case "asteroid":
                  return true;
                case "enemy_ship":
                  return ship.shieldsName === "up";
                case "photon_torpedo":
                  return args.includes("full_spread");
                default:
                  return false;
              }
            },
          },
        ),
      ),
    );
  }
}
