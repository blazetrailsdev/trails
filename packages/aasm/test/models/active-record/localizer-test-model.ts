import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class LocalizerTestModel extends Record {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("opened", { initial: true });
      aasm.state("closed");
      aasm.event("close");
      aasm.event("open");
    });
  }
}
