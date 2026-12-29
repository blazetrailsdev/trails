import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class MultipleNamespaced extends Record {
  static {
    include(this, AASM);

    this.aasm("status", { namespace: "car" }, (aasm) => {
      aasm.state("unsold", { initial: true });
      aasm.state("sold");

      aasm.event("sell", (event) => {
        event.transitions({ from: "unsold", to: "sold" });
      });

      aasm.event("return", (event) => {
        event.transitions({ from: "sold", to: "unsold" });
      });
    });
  }
}
