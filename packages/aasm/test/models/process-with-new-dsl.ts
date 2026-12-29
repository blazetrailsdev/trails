/* eslint-disable @typescript-eslint/no-explicit-any */
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class ProcessWithNewDsl extends Example {
  static {
    include(this, AASM);
  }

  static state(..._args: unknown[]) {
    throw new RuntimeError("wrong state method");
  }

  flagged: any = null;

  static {
    this.aasm((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { afterEnter: "flag" });
      aasm.state("suspended");

      aasm.event("start", (event) => {
        event.transitions({ from: "sleeping", to: "running" });
      });
      aasm.event("stop", (event) => {
        event.transitions({ from: "running", to: "suspended" });
      });
    });
  }

  flag() {
    this.flagged = true;
  }

  static event(..._args: unknown[]) {
    throw new RuntimeError("wrong event method");
  }
}
