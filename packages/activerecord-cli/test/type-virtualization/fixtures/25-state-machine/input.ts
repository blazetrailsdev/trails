import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Vehicle extends Base {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("ignite", (event) => event.transition({ parked: "idling" }));
    });
    this.stateMachine("alarm_state", { attribute: "alarm", namespace: "alarm" }, (machine) => {
      machine.event("enable", (event) => event.transition({ off: "active" }));
    });
  }
}
