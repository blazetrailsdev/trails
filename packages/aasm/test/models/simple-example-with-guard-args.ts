/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class SimpleExampleWithGuardArgs extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("initialised", { initial: true });
      aasm.state("filled_out_with_args");

      aasm.event("fill_out_with_args", (event) => {
        event.transitions({
          guard: ["isArgIsValid"],
          from: "initialised",
          to: "filled_out_with_args",
        });
      });
    });
  }

  isArgIsValid(arg: any) {
    return arg;
  }
}
