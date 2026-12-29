/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class GuardWithParams extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("new", "reviewed", "finalized");

      aasm.event("mark_as_reviewed", (event) => {
        event.transitions({ from: "new", to: "reviewed", guards: ["isUserIsManager"] });
      });
    });
  }

  isUserIsManager(user: any) {
    let ok = false;
    if (user && user.hasRole("manager")) {
      ok = true;
    }
    return ok;
  }
}

export class GuardParamsClass extends Example {
  hasRole(_role: any) {
    return true;
  }
}
