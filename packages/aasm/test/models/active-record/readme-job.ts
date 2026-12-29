import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class ReadmeJob extends Record {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.state("cleaning");

      aasm.event("run", (event) => {
        event.transitions({ from: "sleeping", to: "running" });
      });

      aasm.event("clean", (event) => {
        event.transitions({ from: "running", to: "cleaning" });
      });

      aasm.event("sleep", (event) => {
        event.transitions({ from: ["running", "cleaning"], to: "sleeping" });
      });
    });
  }
}
