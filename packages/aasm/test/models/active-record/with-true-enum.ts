import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class WithTrueEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  value() {
    return "value";
  }

  static {
    this.aasm({ enum: true }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}

export class MultipleWithTrueEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  value() {
    return "value";
  }

  static {
    this.aasm("left", { enum: true }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}
