import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "../../../../../state-machines/lib/state-machines.js";

export class Vehicle {
  [key: string]: any;

  private _timeUsed = 0;

  get timeUsed(): number {
    return this._timeUsed;
  }

  set timeUsed(value: number) {
    this._timeUsed = value;
  }

  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("state", { initial: "parked" }, (machine: any) => {
      const { any, all, same } = machine;
      machine.beforeTransition({ from: "parked", to: any.except("parked"), do: "putOnSeatbelt" });

      machine.afterTransition({ on: "crash", do: "tow" });
      machine.afterTransition({ on: "repair", do: "fix" });
      machine.afterTransition({ from: any, to: "parked" }, (vehicle: any) => {
        vehicle.seatbeltOn = false;
      });

      machine.afterFailure({ on: "ignite", do: "logStartFailure" });

      machine.aroundTransition(async (vehicle: any, _transition: any, block: any) => {
        const start = Date.now();
        await block();
        vehicle.timeUsed += Date.now() - start;
      });

      machine.transition({ from: any, to: "stopped", on: "stop" });

      machine.event("park", (event: any) => {
        event.transition({ from: ["idling", "first_gear"], to: "parked" });
      });

      machine.event("ignite", (event: any) => {
        event.transition({ stalled: same, parked: "idling" });
      });

      machine.event("idle", (event: any) => {
        event.transition({ first_gear: "idling" });
      });

      machine.event("shift_up", (event: any) => {
        event.transition({
          idling: "first_gear",
          first_gear: "second_gear",
          second_gear: "third_gear",
        });
      });

      machine.event("shift_down", (event: any) => {
        event.transition({ third_gear: "second_gear", second_gear: "first_gear" });
      });

      machine.event("crash", (event: any) => {
        event.transition(
          { from: all.except(["parked", "stalled"]), to: "stalled" },
          { if: (vehicle: any) => !vehicle.isPassedInspection() },
        );
      });

      machine.event("repair", (event: any) => {
        event.transition({ stalled: "parked" }, { unless: "autoShopBusy" });
        event.transition({ stalled: same });
      });

      machine.state("parked", (state: any) => {
        state.defineMethod("speed", () => 0);
      });

      machine.state("idling", "first_gear", (state: any) => {
        state.defineMethod("speed", () => 10);
      });

      machine.state(all.except(["parked", "stalled", "idling"]), (state: any) => {
        state.defineMethod("isMoving", () => true);
      });

      machine.state("parked", "stalled", "idling", (state: any) => {
        state.defineMethod("isMoving", () => false);
      });
    });

    (this as any).stateMachine(
      "alarm_state",
      { initial: "active", namespace: "alarm" },
      (machine: any) => {
        machine.event("enable", (event: any) => {
          event.transition({ from: machine.all, to: "active" });
        });

        machine.event("disable", (event: any) => {
          event.transition({ from: machine.all, to: "off" });
        });

        machine.state("active", { value: 1 });
        machine.state("off", { value: 0 });
      },
    );
  }

  constructor() {
    this.seatbeltOn = false;
    this.autoShopBusy = true;
    this.initializeStateMachines();
  }

  putOnSeatbelt(): void {
    this.seatbeltOn = true;
  }

  isPassedInspection(): boolean {
    return false;
  }

  tow(): void {}

  fix(): void {}

  logStartFailure(): void {}
}
