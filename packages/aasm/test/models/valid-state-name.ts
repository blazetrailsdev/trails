import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class ValidStateName extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("invalid", { initial: true });
      aasm.state("valid");

      aasm.event("valid", (event) => {
        event.transitions({ to: "valid", from: ["invalid"] });
      });
    });
  }
}

export class ValidStateNameMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("invalid", { initial: true });
      aasm.state("valid");

      aasm.event("valid", (event) => {
        event.transitions({ to: "valid", from: ["invalid"] });
      });
    });
  }
}
