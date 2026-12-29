import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class FooCallbackMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("open", { initial: true, beforeExit: "beforeExit" });
      aasm.state("closed", { beforeEnter: "beforeEnter" });
      aasm.state("final");

      aasm.event("close", { success: "successCallback" }, (event) => {
        event.transitions({ from: ["open"], to: ["closed"] });
      });

      aasm.event("null", (event) => {
        event.transitions({ from: ["open"], to: ["closed", "final"], guard: "alwaysFalse" });
      });
    });
  }

  static {
    this.aasm("right", { column: "right" }, (aasm) => {
      aasm.state("green", { initial: true });
      aasm.state("yellow");
      aasm.state("red");

      aasm.event("green", (event) => {
        event.transitions({ from: ["yellow"], to: "green" });
      });
      aasm.event("yellow", (event) => {
        event.transitions({ from: ["green", "red"], to: "yellow" });
      });
      aasm.event("red", (event) => {
        event.transitions({ from: ["yellow"], to: "red" });
      });
    });
  }

  alwaysFalse() {
    return false;
  }

  successCallback() {}

  beforeEnter() {}
  beforeExit() {}
}
