import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class WithFalseEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  static {
    this.aasm({ enum: false }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}

export class MultipleWithFalseEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  static {
    this.aasm("left", { enum: false }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}
