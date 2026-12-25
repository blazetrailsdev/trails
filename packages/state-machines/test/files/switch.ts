import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Switch {
  [key: string]: any;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine((machine: any) => {
      machine.event("turn_on", (event: any) => event.transition({ from: event.all, to: "on" }));
      machine.event("turn_off", (event: any) => event.transition({ from: event.all, to: "off" }));
    });
  }
  constructor() {
    this.initializeStateMachines?.();
  }
}
