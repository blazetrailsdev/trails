import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class WithEnumWithoutColumn extends Record {
  static {
    include(this, AASM);
  }

  static {
    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("closed", { initial: true });
      aasm.state("opened");

      aasm.event("view", (event) => {
        event.transitions({ to: "opened", from: "closed" });
      });
    });
  }
}

export class MultipleWithEnumWithoutColumn extends Record {
  static {
    include(this, AASM);
  }

  static {
    this.aasm("left", { column: "status" }, (aasm) => {
      aasm.state("closed", { initial: true });
      aasm.state("opened");

      aasm.event("view", (event) => {
        event.transitions({ to: "opened", from: "closed" });
      });
    });
  }
}
