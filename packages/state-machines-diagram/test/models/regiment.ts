/* eslint-disable @typescript-eslint/no-explicit-any */
import { extend } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { MacroMethods } from "@blazetrails/state-machines";

export class Regiment {
  [key: string]: any;
  morale = 100;
  soldiers = 100;
  commander: any = null;
  supplies = 100;
  casualties = 0;
  battleExperience = 0;
  threats: string[] | null = null;
  enemyPositions: unknown[] | null = null;
  immediateThreats: unknown[] | null = null;
  enemyActivityLevel: any = null;
  defendingCriticalPosition: any = null;
  battleStartTime: number | null = null;
  pikeWallReady: boolean | null = null;

  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("formation", { initial: "column" }, (machine: any) => {
      machine.state("column", (state: any) => {
        state.defineMethod("movementSpeed", () => 2.0);
        state.defineMethod("defenseRating", () => 1.0);
      });

      machine.state("line", (state: any) => {
        state.defineMethod("firepower", () => 3.0);
        state.defineMethod("defenseRating", () => 1.5);
      });

      machine.state("square", (state: any) => {
        state.defineMethod("cavalryDefense", () => 5.0);
        state.defineMethod("movementSpeed", () => 0.5);
      });

      machine.state("wedge", (state: any) => {
        state.defineMethod("chargeBonus", () => 4.0);
        state.defineMethod("breakthroughChance", () => 0.7);
      });

      machine.state("scattered", (state: any) => {
        state.defineMethod("cohesion", () => 0.1);
        state.defineMethod("rallyDifficulty", () => 10);
      });

      machine.state("circle", (state: any) => {
        state.defineMethod("allAroundDefense", () => 3.0);
        state.defineMethod("surroundedBonus", () => 2.0);
      });

      machine.event("deploy", (event: any) =>
        event.transition({ column: "line" }, { if: "isSufficientSpace" }),
      );

      machine.event("form_square", (event: any) => {
        event.transition({ from: ["column", "line"], to: "square" }, { if: "isCavalryThreat" });
        event.transition({ wedge: "square" }, { if: "isEmergencyDefense" });
      });

      machine.event("form_wedge", (event: any) =>
        event.transition(
          { from: ["column", "line"], to: "wedge" },
          { if: (it: Regiment) => it.morale > 70 && it.isCommanderPresent() },
        ),
      );

      machine.event("form_circle", (event: any) =>
        event.transition({ from: ["line", "square"], to: "circle" }, { if: "isSurrounded" }),
      );

      machine.event("break_formation", (event: any) =>
        event.transition(
          { from: event.any.except("scattered"), to: "scattered" },
          { if: (it: Regiment) => it.morale < 20 || it.casualties > 50 },
        ),
      );

      machine.event("rally", (event: any) =>
        event.transition(
          { scattered: "column" },
          { if: (it: Regiment) => it.isCommanderAlive() && it.morale > 40 },
        ),
      );

      machine.event("reform", (event: any) =>
        event.transition(
          { from: ["square", "wedge", "circle"], to: "line" },
          { unless: "isUnderImmediateThreat" },
        ),
      );

      machine.beforeTransition({ from: machine.any, to: "scattered" }, (it: Regiment) =>
        it.applyPanicCasualties(),
      );

      machine.afterTransition({ to: "square" }, (it: Regiment) => it.preparePikes());
    });

    (this as any).stateMachine("supply_state", { initial: "supplied" }, (machine: any) => {
      machine.state("supplied", (state: any) => {
        state.defineMethod("combatEffectiveness", () => 1.0);
      });

      machine.state("low_supplies", (state: any) => {
        state.defineMethod("combatEffectiveness", () => 0.8);
      });

      machine.state("foraging", (state: any) => {
        state.defineMethod("isVulnerableToAmbush", () => true);
      });

      machine.state("starving", (state: any) => {
        state.defineMethod("combatEffectiveness", () => 0.4);
        state.defineMethod("desertionRate", () => 0.1);
      });

      machine.event("consume_supplies", (event: any) => {
        event.transition({ supplied: "low_supplies" }, { if: (it: Regiment) => it.supplies < 30 });
        event.transition({ low_supplies: "starving" }, { if: (it: Regiment) => it.supplies <= 0 });
      });

      machine.event("send_foragers", (event: any) =>
        event.transition(
          { from: ["low_supplies", "starving"], to: "foraging" },
          { if: "isSafeToForage" },
        ),
      );

      machine.event("resupply", (event: any) =>
        event.transition({ from: ["low_supplies", "foraging", "starving"], to: "supplied" }),
      );

      machine.afterTransition({ on: "resupply", to: "supplied" }, (regiment: Regiment) => {
        regiment.supplies = 100;
      });

      machine.event("foraging_success", (event: any) =>
        event.transition({ foraging: "low_supplies" }),
      );

      machine.afterTransition(
        { on: "foraging_success", to: "low_supplies" },
        (regiment: Regiment) => {
          regiment.supplies += 20;
        },
      );
    });

    (this as any).stateMachine("readiness", { initial: "fresh" }, (machine: any) => {
      machine.state("fresh");
      machine.state("engaged");
      machine.state("exhausted");
      machine.state("victorious");
      machine.state("routed");

      machine.event("enter_battle", (event: any) => {
        event.transition({ fresh: "engaged" });
        event.transition({ exhausted: "engaged" }, { if: "isDesperateDefense" });
      });

      machine.event("win_engagement", (event: any) =>
        event.transition(
          { engaged: "victorious" },
          { if: (it: Regiment) => it.morale > 60 && it.casualties < 30 },
        ),
      );

      machine.event("lose_engagement", (event: any) =>
        event.transition(
          { engaged: "routed" },
          { if: (it: Regiment) => it.morale < 30 || it.casualties > 60 },
        ),
      );

      machine.event("exhaust", (event: any) =>
        event.transition(
          { engaged: "exhausted" },
          { if: (it: Regiment) => it.battleDuration() > 480 },
        ),
      );

      machine.event("rest", (event: any) =>
        event.transition({ from: ["exhausted", "victorious"], to: "fresh" }),
      );
    });
  }

  isSufficientSpace() {
    return true;
  }

  isCavalryThreat() {
    return this.threats?.includes("cavalry");
  }

  isEmergencyDefense() {
    return this.morale < 40 && this.isSurrounded();
  }

  isSurrounded() {
    return this.enemyPositions && this.enemyPositions.length >= 3;
  }

  isCommanderPresent() {
    return this.commander?.isAlive() && this.commander.isWithRegiment();
  }

  isCommanderAlive() {
    return this.commander?.isAlive();
  }

  isUnderImmediateThreat() {
    return this.immediateThreats && this.immediateThreats.length !== 0;
  }

  applyPanicCasualties() {
    return (this.casualties += this.soldiers * 0.1);
  }

  preparePikes() {
    return (this.pikeWallReady = true);
  }

  isSafeToForage() {
    if (this.isSurrounded()) return false;
    if (this.enemyActivityLevel === null) throw new NoMethodError("undefined method '<' for nil");
    return this.enemyActivityLevel < 3;
  }

  isDesperateDefense() {
    return this.defendingCriticalPosition;
  }

  battleDuration() {
    return this.battleStartTime === null ? 0 : Date.now() / 1000 - this.battleStartTime;
  }
}
