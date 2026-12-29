/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Writer extends Record {
  aasmWriteState(_state: any) {
    return "fo";
  }
  static {
    include(this, AASM);
  }
}
