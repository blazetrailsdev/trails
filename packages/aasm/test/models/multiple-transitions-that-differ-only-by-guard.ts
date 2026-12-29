/* eslint-disable @typescript-eslint/no-explicit-any */
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class MultipleTransitionsThatDifferOnlyByGuard extends Example {
  static {
    include(this, AASM);
  }

  executedSecond: any = null;

  static {
    this.aasm((aasm) => {
      aasm.state("start", { initial: true });
      aasm.state("gone");

      aasm.event("go", (event) => {
        event.transitions({
          from: "start",
          to: "gone",
          guard: "returnsFalse",
          after: "thisShouldNotExecute",
        });
        event.transitions({
          from: "start",
          to: "gone",
          guard: "returnsTrue",
          after: "thisShouldExecute",
        });
      });
    });
  }

  returnsFalse() {
    return false;
  }

  returnsTrue() {
    return true;
  }

  thisShouldNotExecute() {
    throw new RuntimeError("This should not execute");
  }

  thisShouldExecute() {
    this.executedSecond = true;
  }
}
