/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class Thief extends Record {
  static {
    this.tableName = "thieves";
  }

  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("rich");
      aasm.state("jailed");
      aasm.initialState((thief: any) => (thief.skilled ? "rich" : "jailed"));
    });
  }
  static {
    attrAccessor(this, "skilled", "aasm_state");
  }
}

export class MultipleThief extends Record {
  static {
    this.tableName = "multiple_thieves";
  }

  static {
    include(this, AASM);

    this.aasm("left", { column: "aasm_state" }, (aasm) => {
      aasm.state("rich");
      aasm.state("jailed");
      aasm.initialState((thief: any) => (thief.skilled ? "rich" : "jailed"));
    });
  }
  static {
    attrAccessor(this, "skilled", "aasm_state");
  }
}
