/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class TimestampsExample extends Example {
  static {
    include(this, AASM);
  }

  opened_at: any = null;
  get closed_at(): any {
    return null;
  }

  static {
    this.aasm({ timestamps: true }, (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("open", (event) => {
        event.transitions({ to: "opened" });
      });

      aasm.event("close", (event) => {
        event.transitions({ to: "closed" });
      });
    });
  }
}
