import { Vehicle } from "./vehicle.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Car extends Vehicle {
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine((machine: any) => {
      machine.event("reverse", (event: any) =>
        event.transition({ from: ["parked", "idling", "first_gear"], to: "backing_up" }),
      );
      machine.event("park", (event: any) => event.transition({ backing_up: "parked" }));
      machine.event("idle", (event: any) => event.transition({ backing_up: "idling" }));
      machine.event("shift_up", (event: any) => event.transition({ backing_up: "first_gear" }));
    });
  }
}
