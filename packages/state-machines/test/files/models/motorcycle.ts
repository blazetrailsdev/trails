import { Vehicle } from "./vehicle.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Motorcycle extends Vehicle {
  static exampleClassMethod(_args: any = {}): void {}

  static {
    extend(this, MacroMethods);
    (this as any).stateMachine({ initial: "idling" }, (machine: any) =>
      machine.state("first_gear", (state: any) => {
        state.defineMethod("decibels", function (this: any) {
          return 1.0;
        });
        state.exampleClassMethod();
      }),
    );
  }
}
