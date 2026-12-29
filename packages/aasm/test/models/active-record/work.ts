import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Work extends Record {
  static {
    include(this, AASM);
  }
}
