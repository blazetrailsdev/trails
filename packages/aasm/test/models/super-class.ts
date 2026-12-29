import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class SuperClass extends Example {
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

  async updateState() {
    if (await this.mayFoo()) {
      return this.fooBang();
    }
  }
}

export class SuperClassMultiple extends Example {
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

  static {
    this.aasm("right", (aasm) => {
      aasm.state("opened");
      aasm.state("closed");

      aasm.event("close", (event) => {
        event.transitions({ to: "closed", from: ["opened"] });
      });
    });
  }

  async updateState() {
    if (await this.mayFoo()) {
      return this.fooBang();
    }
  }
}
