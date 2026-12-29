import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class NoScope extends Record {
  static {
    include(this, AASM);

    this.aasm({ createScopes: false }, (aasm) => {
      aasm.state("pending", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({ from: "pending", to: "running" });
      });
    });
  }
}

export class MultipleNoScope extends Record {
  static {
    include(this, AASM);

    this.aasm("left", { column: "aasm_state", createScopes: false }, (aasm) => {
      aasm.state("pending", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({ from: "pending", to: "running" });
      });
    });
  }
}
