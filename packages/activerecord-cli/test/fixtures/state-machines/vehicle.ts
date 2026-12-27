import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Vehicle extends Base {
  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      const { any } = machine;
      machine.beforeTransition({ from: "parked", to: any.except("parked") }, "putOnSeatbelt");
      machine.afterTransition({ on: "tow", to: "impounded" }, () => null);
      machine.event("ignite", (event) => {
        event.transition({ parked: "idling" }, { if: "isSeatbeltOn" });
      });
      machine.event("shift_up", "tow", (event) => event.transition({ idling: "first_gear" }));
      machine.event("park", (event) => {
        event.transition({ from: ["idling", "first_gear"], to: "parked" });
      });
      machine.transition(new Map([[["stalled", "idling"], "scrapped"]]), { on: "scrap" });
      machine.state("stalled", (state) => state.transition({ to: "idling", on: "repair" }));
    });
  }
}
