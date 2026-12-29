/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class MultiTransitioner extends Example {
  static {
    include(this, AASM);
  }

  canRun: any = false;

  static {
    this.aasm((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.state("dancing");
      aasm.state("dead");

      aasm.event("start", (event) => {
        event.transitions({ from: "sleeping", to: "running", guard: "isRunnable" });
        event.transitions({ from: "sleeping", to: "dancing" });
      });

      aasm.event("sleep", (event) => {
        event.transitions({ to: "sleeping", if: "isAlive" });
        event.transitions({ to: "dead", from: ["running", "dancing"] });
      });
    });
  }

  isRunnable() {
    return this.canRun;
  }

  isAlive() {
    return true;
  }
}
