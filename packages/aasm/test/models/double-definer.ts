import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class DoubleDefiner extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("started");
      aasm.state("finished");

      aasm.event("finish", (event) => {
        event.transitions({ from: "started", to: "finished" });
      });

      aasm.state("finished", { beforeEnter: "doEnter" });
      aasm.event("finish", (event) => {
        event.transitions({ from: "started", to: "finished", after: "doOnTransition" });
      });
    });
  }

  doEnter() {}
  doOnTransition() {}
}
