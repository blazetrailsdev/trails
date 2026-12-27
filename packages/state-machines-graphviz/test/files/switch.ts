import { extend } from "@blazetrails/ruby-compat/include";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { MacroMethods } from "@blazetrails/state-machines";

export class Switch {
  static {
    Object.defineProperty(this, "name", { value: `Switch_${kernelRand(1_000_000)}` });

    extend(this, MacroMethods).stateMachine((machine) => {
      machine.event("turn_on", (event) => event.transition({ from: event.all, to: "on" }));

      machine.event("turn_off", (event) => event.transition({ from: event.all, to: "off" }));
    });
  }
}
