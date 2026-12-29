import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class ThisNameBetterNotBeInUse extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("initial");
      aasm.state("symbol");
      aasm.state("string");
      aasm.state("array");
      aasm.state("proc");
    });
  }
}
