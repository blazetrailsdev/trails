import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Switch extends Base {
  static {
    this.attribute("level", "integer");
    extend(this, MacroMethods).stateMachine("level", { initial: "off" }, (machine) => {
      machine.event("flip", (event) => event.transition({ off: "on" }));
    });
    extend(this, MacroMethods).stateMachine("alarm_state", { namespace: "alarm" }, (machine) => {
      machine.event("enable", (event) => event.transition({ off: "active" }));
    });
  }
}
