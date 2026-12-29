/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class WithStateArgMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("open", { initial: true });
      aasm.state("closed");
      aasm.state("out_to_lunch");

      aasm.event(
        "close",
        {
          before: "beforeMethod",
          after: "afterMethod",
          beforeSuccess: "beforeSuccessMethod",
          success: "successMethod",
        },
        (event) => {
          event.transitions({ to: "closed", from: ["open"], after: "transitionMethod" });
          event.transitions({ to: "out_to_lunch", from: ["open"], after: "transitionMethod2" });
        },
      );
    });
  }

  beforeMethod(_arg: any) {}

  beforeSuccessMethod(_arg: any) {}

  afterMethod(_arg: any) {}

  transitionMethod(_arg: any) {}

  transitionMethod2(_arg: any) {}

  successMethod(_arg: any) {}
}
