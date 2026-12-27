import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Lamp extends Base {
  static {
    this.enum("mode", { dim: 0, bright: 1 });
    extend(this, MacroMethods).stateMachine({ initial: "off" }, (machine) => {
      machine.event("dim", (event) => event.transition({ off: "low" }));
    });
  }
}
