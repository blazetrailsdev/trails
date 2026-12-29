import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class ComplexActiveRecordExample extends Record {
  static {
    include(this, AASM);

    this.aasm("left", { column: "left" }, (aasm) => {
      aasm.state("one", { initial: true });
      aasm.state("two");
      aasm.state("three");

      aasm.event("increment", (event) => {
        event.transitions({ from: "one", to: "two", guard: "isAllowed" });
        event.transitions({ from: "two", to: "three" });
      });
      aasm.event("reset", (event) => {
        event.transitions({ from: "three", to: "one" });
      });
    });
  }

  isAllowed() {
    return true;
  }

  static {
    this.aasm("right", { column: "right" }, (aasm) => {
      aasm.state("alpha", { initial: true });
      aasm.state("beta");
      aasm.state("gamma");

      aasm.event("level_up", (event) => {
        event.transitions({ from: "alpha", to: "beta" });
        event.transitions({ from: "beta", to: "gamma" });
      });
      aasm.event("level_down", (event) => {
        event.transitions({ from: "gamma", to: "beta" });
        event.transitions({ from: "beta", to: "alpha" });
      });
    });
  }
}
