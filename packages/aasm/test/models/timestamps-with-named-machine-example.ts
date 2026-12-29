/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class TimestampsWithNamedMachineExample extends Example {
  static {
    include(this, AASM);
  }

  opened_at: any = null;

  static {
    this.aasm("my_state", { timestamps: true }, (aasm) => {
      aasm.state("opened");

      aasm.event("open", (event) => {
        event.transitions({ to: "opened" });
      });
    });
  }
}
