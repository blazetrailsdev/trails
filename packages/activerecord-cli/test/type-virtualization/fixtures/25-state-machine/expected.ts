import type { StateMachineMethods as __TrailsStateMachineMethods } from "@blazetrails/state-machines";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

export class Vehicle extends Base {
  declare static stateMachine: import("@blazetrails/state-machines").StateMachineClassMethods<{ state: string; event: string }>["stateMachine"];

  static {
    extend(this, MacroMethods).stateMachine({ initial: "parked" }, (machine) => {
      machine.event("ignite", (event) => event.transition({ parked: "idling" }));
    });
    this.stateMachine("alarm_state", { attribute: "alarm", namespace: "alarm" }, (machine) => {
      machine.event("enable", (event) => event.transition({ off: "active" }));
    });
  }
}
export interface Vehicle extends Omit<__TrailsStateMachineMethods<{ action: "save"; state: "parked" | "idling"; event: "ignite" }>, keyof InstanceType<typeof Base>>, Omit<__TrailsStateMachineMethods<{ name: "alarm_state"; attribute: "alarm"; namespace: "alarm"; action: "save"; state: "off" | "active"; event: "enable" }>, keyof InstanceType<typeof Base>> {
  constructor: typeof Vehicle;
  isState: (state: (InstanceType<typeof Base> extends { isState: (name: infer N, ...args: never[]) => unknown } ? N : never) | "parked" | "idling" | null) => boolean;
  fireStateEvent: (event: (InstanceType<typeof Base> extends { fireStateEvent: (name: infer N, ...args: never[]) => unknown } ? N : never) | "ignite", ...args: unknown[]) => ReturnType<__TrailsStateMachineMethods<{ action: "save"; state: "parked" | "idling"; event: "ignite" }>["fireStateEvent"]>;
  isAlarmState: (state: (InstanceType<typeof Base> extends { isAlarmState: (name: infer N, ...args: never[]) => unknown } ? N : never) | "off" | "active" | null) => boolean;
  fireAlarmStateEvent: (event: (InstanceType<typeof Base> extends { fireAlarmStateEvent: (name: infer N, ...args: never[]) => unknown } ? N : never) | "enable", ...args: unknown[]) => ReturnType<__TrailsStateMachineMethods<{ name: "alarm_state"; attribute: "alarm"; namespace: "alarm"; action: "save"; state: "off" | "active"; event: "enable" }>["fireAlarmStateEvent"]>;
}

