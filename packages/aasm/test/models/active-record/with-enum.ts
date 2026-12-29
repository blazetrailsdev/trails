import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class WithEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  static test() {
    return {};
  }

  static {
    this.aasm({ enum: "test" }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}

export class MultipleWithEnum extends Record {
  static {
    include(this, AASM);
  }

  static {
    attrAccessor(this, "aasm_state");
  }

  static test() {
    return {};
  }

  static {
    this.aasm("left", { enum: "test" }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });
    });
  }
}
