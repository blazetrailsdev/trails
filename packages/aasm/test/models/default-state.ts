/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class DefaultState extends Example {
  transientStore: any = null;
  persistedStore: any = null;
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("alpha", { initial: true, display: "ALPHA" });
      aasm.state("beta");
      aasm.state("gamma");
      aasm.event("release", (event) => {
        event.transitions({ from: ["alpha", "beta", "gamma"], to: "beta" });
      });
    });
  }
}
