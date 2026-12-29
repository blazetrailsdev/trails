import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class InstanceLevelSkipValidationExample extends Record {
  static {
    include(this, AASM);

    this.aasm("state", (aasm) => {
      aasm.state("new", { initial: true });
      aasm.state("draft");
      aasm.state("complete");

      aasm.event("set_draft", (event) => {
        event.transitions({ from: "new", to: "draft" });
      });

      aasm.event("complete", (event) => {
        event.transitions({ from: ["draft", "new"], to: "complete" });
      });
    });
  }

  static {
    this.validates("some_string", { presence: true });
  }
}
