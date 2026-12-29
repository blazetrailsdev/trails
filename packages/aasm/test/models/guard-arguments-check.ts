/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class GuardArgumentsCheck extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("new", "reviewed", "finalized");

      aasm.event(
        "mark_as_reviewed",
        { guard: (record: any, ...args: any[]) => record.argumentsList(...args) },
        (event) => {
          event.transitions({ from: "new", to: "reviewed" });
        },
      );
    });
  }

  argumentsList(arg1: any, _arg2: any) {
    if (arg1 != null) return false;
    return true;
  }
}
