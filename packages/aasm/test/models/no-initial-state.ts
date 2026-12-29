import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class NoInitialState extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("read");
      aasm.state("ended");

      aasm.event("foo", (event) => {
        event.transitions({ to: "ended", from: ["read"] });
      });
    });
  }
}

export class NoInitialStateMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("read");
      aasm.state("ended");

      aasm.event("foo", (event) => {
        event.transitions({ to: "ended", from: ["read"] });
      });
    });
  }
}
