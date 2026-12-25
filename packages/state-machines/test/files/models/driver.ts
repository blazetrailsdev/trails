import { ModelBase } from "./model-base.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Driver extends ModelBase {
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("status", { initial: "parked" }, (machine: any) => {
      machine.event("park", (event: any) => event.transition({ idling: "parked" }));
      machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    });
  }

  constructor() {
    super();
    this.initializeStateMachines();
  }
}
