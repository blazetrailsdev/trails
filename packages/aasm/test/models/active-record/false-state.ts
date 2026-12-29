import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class FalseState extends Record {
  static {
    include(this, AASM);
  }

  constructor(attributes?: object) {
    super(attributes);
    this.aasm_state = false;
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

export class MultipleFalseState extends Record {
  static {
    include(this, AASM);
  }

  constructor(attributes?: object) {
    super(attributes);
    this.aasm_state = false;
  }

  static {
    this.aasm("left", (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}
