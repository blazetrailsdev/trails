/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class GuardWithParamsMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("new", "reviewed", "finalized");

      aasm.event("mark_as_reviewed", (event) => {
        event.transitions({ from: "new", to: "reviewed", guards: ["isUserIsManager"] });
      });
    });
  }

  isUserIsManager(user: any) {
    let ok = false;
    if (user.hasRole("manager")) {
      ok = true;
    }
    return ok;
  }
}
