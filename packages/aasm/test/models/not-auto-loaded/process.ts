import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class Process extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("sleeping");
      aasm.state("running");
      aasm.state("suspended");

      aasm.event("start", (event) => {
        event.transitions({ from: "sleeping", to: "running" });
      });

      aasm.event("stop", (event) => {
        event.transitions({ from: "running", to: "suspended" });
      });
    });
  }
}
