import { SuperClass, SuperClassMultiple } from "./super-class.js";
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";

export class SubClassWithMoreStates extends SuperClass {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("foo");
    });
  }
}

export class SubClassWithMoreStatesMultiple extends SuperClassMultiple {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("foo");
    });
  }
  static {
    this.aasm("right", (aasm) => {
      aasm.state("archived");
    });
  }
}
