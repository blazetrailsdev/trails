import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class ThreadStorage {
  [key: string]: any;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine("state", { initial: "stopped" }, (machine: any) => {
      machine.event("start", (event: any) => event.transition({ stopped: "running" }));
      machine.beforeTransition(() => ThreadStorage.store().push("before_transition"));
      machine.afterTransition(() => ThreadStorage.store().push("after_transition"));
      machine.aroundTransition(async (_0: any, _1: any, block: any) => {
        ThreadStorage.store().push("before_around_transition");
        await block();
        return ThreadStorage.store().push("after_around_transition");
      });
    });
  }
  static store(): any {
    return Fiber.get("store") ?? Fiber.set("store", []);
  }
  static flushBang() {
    Fiber.set("store", null);
  }
  constructor() {
    this.initializeStateMachines?.();
  }
}
