import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class TimestampExample extends Record {
  static {
    include(this, AASM);

    this.aasm({ column: "aasm_state", timestamps: true }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("open", (event) => {
        event.transitions({ to: "opened" });
      });

      aasm.event("close", (event) => {
        event.transitions({ to: "closed" });
      });
    });
  }
}
