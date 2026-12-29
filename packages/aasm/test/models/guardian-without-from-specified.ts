import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class GuardianWithoutFromSpecified extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("alpha", { initial: true });
      aasm.state("beta");
      aasm.state("gamma");

      aasm.event("use_guards_where_the_first_fails", (event) => {
        event.transitions({ to: "beta", guard: "fail" });
        event.transitions({ to: "gamma", guard: "succeed" });
      });
    });
  }

  fail() {
    return false;
  }
  succeed() {
    return true;
  }
}
