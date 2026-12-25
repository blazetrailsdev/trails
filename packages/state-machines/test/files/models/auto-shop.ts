import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class AutoShop {
  [key: string]: any;
  numCustomers: any = null;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine({ initial: "available" }, (machine: any) => {
      machine.afterTransition({ available: machine.any, do: "incrementCustomers" });
      machine.afterTransition({ busy: machine.any, do: "decrementCustomers" });
      machine.event("tow_vehicle", (event: any) => event.transition({ available: "busy" }));
      machine.event("fix_vehicle", (event: any) => event.transition({ busy: "available" }));
    });
  }
  constructor() {
    this.numCustomers = 0;
    this.initializeStateMachines?.();
  }
  incrementCustomers() {
    return (this.numCustomers += 1);
  }
  decrementCustomers() {
    return (this.numCustomers -= 1);
  }
}
