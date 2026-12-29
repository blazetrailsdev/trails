/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Transient extends Record {
  aasmWriteStateWithoutPersistence(_state: any) {
    return "fum";
  }
  static {
    include(this, AASM);
  }
}
