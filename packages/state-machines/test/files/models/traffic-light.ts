import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { rbFSend } from "@blazetrails/ruby-compat/object";

export class TrafficLight {
  [key: string]: any;
  static {
    extend(this, MacroMethods);
    (this as any).stateMachine({ initial: "stop" }, (machine: any) => {
      machine.event("cycle", (event: any) =>
        event.transition({ stop: "proceed", proceed: "caution", caution: "stop" }),
      );
      machine.state("stop", (state: any) =>
        state.defineMethod("color", function (this: any, transform: any, block?: any) {
          const value = "red";
          return block === undefined ? rbFSend(value, transform) : block(value);
        }),
      );
      machine.state(machine.all.except("proceed"), (state: any) =>
        state.defineMethod("isCaptureViolations", function (this: any) {
          return true;
        }),
      );
      machine.state("proceed", (state: any) => {
        state.defineMethod("color", function (this: any, _transform: any) {
          return "green";
        });
        state.defineMethod("isCaptureViolations", function (this: any) {
          return false;
        });
      });
      machine.state("caution", (state: any) =>
        state.defineMethod("color", function (this: any, _transform: any) {
          return "yellow";
        }),
      );
    });
  }
  constructor() {
    this.initializeStateMachines?.();
  }
  color(transform: any = "toString", block?: any) {
    return rbCallSuper(this, TrafficLight.prototype.color, transform, block);
  }
}
