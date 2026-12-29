import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Gate extends Record {
  static {
    include(this, AASM);
  }

  value() {
    return "value";
  }

  static {
    this.aasm((aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}

export class MultipleGate extends Record {
  static {
    include(this, AASM);
  }

  value() {
    return "value";
  }

  static {
    this.aasm("left", { column: "aasm_state" }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}
