import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { ApplicationRecord as Model } from "./application-record.js";

export class Truck extends Model {
  static withoutStatuses(...statuses: string[]): string {
    return statuses.join();
  }

  static {
    extend(this, MacroMethods).stateMachine("status", { initial: "empty" }, (machine) => {
      machine.event("load", (event) => event.transition({ empty: "loaded" }));
    });
    extend(this, MacroMethods).stateMachine(
      "alarm_state",
      { attribute: "alarm", namespace: "alarm", plural: "alarms", action: null },
      (machine) => {
        machine.event("enable", (event) => event.transition({ off: "active" }));
      },
    );
  }
}
