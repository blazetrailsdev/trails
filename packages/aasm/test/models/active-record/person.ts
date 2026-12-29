import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Base extends Record {
  static {
    include(this, AASM);

    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("inactive", { initial: true });
      aasm.state("active");

      aasm.event("activate", (event) => {
        event.transitions({ from: "inactive", to: "active" });
      });

      aasm.event("deactivate", (event) => {
        event.transitions({ from: "active", to: "inactive" });
      });
    });
  }

  static {
    this.abstractClass = true;
  }
  static {
    this.tableName = "aasm_users";
  }
}

export class Person extends Base {}
