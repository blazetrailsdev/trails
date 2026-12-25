import { ModelBase } from "./model-base.js";
import { AutoShop } from "./auto-shop.js";
import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Vehicle extends ModelBase {
  autoShop: any = null;
  seatbeltOn: any = null;
  insurancePremium: any = null;
  forceIdle: any = null;
  callbacks: any = null;
  saved: any = null;
  timeElapsed: any = null;
  lastTransitionArgs: any = null;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine(
      {
        initial: (vehicle: any) => {
          if (vehicle.forceIdle) {
            return "idling";
          } else {
            return "parked";
          }
        },
        action: "save",
      },
      (machine: any) => {
        machine.beforeTransition(
          (vehicle: any, transition: any) => (vehicle.lastTransitionArgs = transition.args),
        );
        machine.beforeTransition({ parked: machine.any, do: "putOnSeatbelt" });
        machine.beforeTransition({
          from: machine.any,
          to: "stalled",
          do: "increaseInsurancePremium",
        });
        machine.afterTransition({
          from: machine.any,
          to: "parked",
          do: (vehicle: any) => (vehicle.seatbeltOn = false),
        });
        machine.afterTransition({ on: "crash", do: "tow" });
        machine.afterTransition({ on: "repair", do: "fix" });
        machine.afterTransition({
          from: machine.any,
          to: "parked",
          do: (vehicle: any) => vehicle.callbacks.push("before_enter_parked"),
        });
        machine.beforeTransition({
          from: machine.any,
          to: "idling",
          do: (vehicle: any) => vehicle.callbacks.push("before_enter_idling"),
        });
        machine.aroundTransition(async (vehicle: any, _transition: any, block: any) => {
          const time: any = Date.now();
          await block();
          return (vehicle.timeElapsed = Date.now() - time);
        });
        machine.event(machine.all, (event: any) => event.transition({ locked: "parked" }));
        machine.event("park", (event: any) =>
          event.transition({ from: ["idling", "first_gear"], to: "parked" }),
        );
        machine.event("ignite", (event: any) => {
          event.transition({ stalled: "stalled" });
          event.transition({ parked: "idling" });
        });
        machine.event("idle", (event: any) => event.transition({ first_gear: "idling" }));
        machine.event("shift_up", (event: any) =>
          event.transition({
            idling: "first_gear",
            first_gear: "second_gear",
            second_gear: "third_gear",
          }),
        );
        machine.event("shift_down", (event: any) => {
          event.transition({ third_gear: "second_gear" });
          event.transition({ second_gear: "first_gear" });
        });
        machine.event("crash", (event: any) =>
          event.transition(
            { from: ["first_gear", "second_gear", "third_gear"], to: "stalled" },
            { if: (vehicle: any) => vehicle.autoShop.isAvailable() },
          ),
        );
        machine.event("repair", (event: any) =>
          event.transition({ stalled: "parked" }, { if: "isAutoShopBusy" }),
        );
      },
    );
    (this as any).stateMachine(
      "insurance_state",
      { initial: "inactive", namespace: "insurance" },
      (machine: any) => {
        machine.event("buy", (event: any) => event.transition({ inactive: "active" }));
        machine.event("cancel", (event: any) => event.transition({ active: "inactive" }));
      },
    );
  }
  constructor(attributes: any = {}) {
    super();
    Object.assign(this, {
      autoShop: new AutoShop(),
      seatbeltOn: false,
      insurancePremium: 50,
      forceIdle: false,
      callbacks: [],
      saved: false,
      ...attributes,
    });
    this.initializeStateMachines();
  }
  async save() {
    return await rbCallSuper(this, Vehicle.prototype.save);
  }
  isNewRecord() {
    return this.saved === false;
  }
  async park() {
    return await rbCallSuper(this, Vehicle.prototype.park);
  }
  async tow() {
    return await this.autoShop.towVehicle();
  }
  async fix() {
    return await this.autoShop.fixVehicle();
  }
  decibels() {
    return 0.0;
  }
  putOnSeatbelt() {
    return (this.seatbeltOn = true);
  }
  increaseInsurancePremium() {
    return (this.insurancePremium += 100);
  }
  isAutoShopBusy() {
    return this.autoShop.isBusy();
  }
}
