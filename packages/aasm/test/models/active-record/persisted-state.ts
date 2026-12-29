import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class PersistedState extends Record {
  static {
    attrAccessor(this, "transientStore", "persistedStore");
  }
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("alpha", { initial: true });
      aasm.state("beta");
      aasm.state("gamma");
      aasm.event("release", (event) => {
        event.transitions({ from: ["alpha", "beta", "gamma"], to: "beta" });
      });
    });
  }
}
