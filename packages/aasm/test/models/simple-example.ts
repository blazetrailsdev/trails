import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class SimpleExample extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("initialised", { initial: true });
      aasm.state("filled_out");
      aasm.state("denied");
      aasm.state("authorised");

      aasm.event("fill_out", (event) => {
        event.transitions({ from: "initialised", to: "filled_out" });
      });

      aasm.event("deny", (event) => {
        event.transitions({ from: "initialised", to: "denied" });
      });

      aasm.event("authorise", (event) => {
        event.transitions({ from: "filled_out", to: "authorised" });
      });
    });
  }
}
