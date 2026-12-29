import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Reader extends Record {
  static {
    this.tableName = "aasm_readers";
  }

  static {
    include(this, AASM);
  }

  aasmReadState() {
    return "fi";
  }
}
