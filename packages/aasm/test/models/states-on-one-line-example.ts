import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class StatesOnOneLineExample extends Example {
  static {
    include(this, AASM);

    this.aasm("one_line", (aasm) => {
      aasm.state("initial", { initial: true });
      aasm.state("first", "second");
    });
  }
}
