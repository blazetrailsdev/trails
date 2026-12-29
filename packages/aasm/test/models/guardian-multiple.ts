import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class GuardianMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("alpha", { initial: true });
      aasm.state("beta");

      aasm.event("use_one_guard_that_succeeds", (event) => {
        event.transitions({ from: "alpha", to: "beta", guard: "succeed" });
      });
      aasm.event("use_one_guard_that_fails", (event) => {
        event.transitions({ from: "alpha", to: "beta", guard: "fail" });
      });

      aasm.event("use_guards_that_succeed", (event) => {
        event.transitions({ from: "alpha", to: "beta", guards: ["succeed", "anotherSucceed"] });
      });
      aasm.event("use_guards_where_the_first_fails", (event) => {
        event.transitions({ from: "alpha", to: "beta", guards: ["succeed", "fail"] });
      });
      aasm.event("use_guards_where_the_second_fails", (event) => {
        event.transitions({ from: "alpha", to: "beta", guards: ["fail", "succeed"] });
      });

      aasm.event(
        "use_event_guards_that_succeed",
        { guards: ["succeed", "anotherSucceed"] },
        (event) => {
          event.transitions({ from: "alpha", to: "beta" });
        },
      );
      aasm.event(
        "use_event_and_transition_guards_that_succeed",
        { guards: ["succeed", "anotherSucceed"] },
        (event) => {
          event.transitions({ from: "alpha", to: "beta", guards: ["moreSucceed"] });
        },
      );
      aasm.event(
        "use_event_guards_where_the_first_fails",
        { guards: ["succeed", "fail"] },
        (event) => {
          event.transitions({ from: "alpha", to: "beta" });
        },
      );
      aasm.event(
        "use_event_guards_where_the_second_fails",
        { guards: ["fail", "succeed"] },
        (event) => {
          event.transitions({ from: "alpha", to: "beta", guard: "anotherSucceed" });
        },
      );
      aasm.event(
        "use_event_and_transition_guards_where_third_fails",
        { guards: ["succeed", "anotherSucceed"] },
        (event) => {
          event.transitions({ from: "alpha", to: "beta", guards: ["fail"] });
        },
      );
    });
  }

  fail() {
    return false;
  }

  succeed() {
    return true;
  }
  anotherSucceed() {
    return true;
  }
  moreSucceed() {
    return true;
  }
}
