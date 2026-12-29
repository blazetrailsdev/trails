/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class ParametrisedEventMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("showering");
      aasm.state("working");
      aasm.state("dating");
      aasm.state("prettying_up");

      aasm.event("wakeup", (event) => {
        event.transitions({ from: "sleeping", to: ["showering", "working"] });
      });

      aasm.event("dress", (event) => {
        event.transitions({ from: "sleeping", to: "working", after: "wearClothes" });
        event.transitions({
          from: "showering",
          to: ["working", "dating"],
          after: (record: any, ...args: any[]) => record.wearClothes(...args),
        });
        event.transitions({
          from: "showering",
          to: "prettying_up",
          after: ["conditionHair", "fixHair"],
        });
      });
    });
  }

  wearClothes(_shirtColor: any, _trouserType: any = null) {}

  conditionHair() {}

  fixHair() {}
}
