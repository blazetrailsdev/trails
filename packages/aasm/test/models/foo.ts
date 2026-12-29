import { classModule, include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class Fooable {
  static readonly [classModule] = true;

  static included(base: typeof Example): void {
    base.aasm((aasm) => {
      aasm.state("open", { initial: true, beforeExit: "beforeExit" });
      aasm.state("closed", { beforeEnter: "beforeEnter" });
      aasm.state("final");

      aasm.event("close", { success: "successCallback" }, (event) => {
        event.transitions({ from: ["open"], to: ["closed"] });
      });

      aasm.event("null", (event) => {
        event.transitions({ from: ["open"], to: ["closed", "final"], guard: "alwaysFalse" });
      });
    });
  }

  alwaysFalse(): boolean {
    return false;
  }

  successCallback(): void {}

  beforeEnter(): void {}

  beforeExit(): void {}
}

export class Foo extends Example {
  static {
    include(this, AASM);
    include(this, Fooable);
  }
}

export class FooGlobal extends Example {
  static {
    include(this, AASM);
    include(this, Fooable);
  }
}

export class FooTwo extends Foo {
  static {
    include(this, AASM);
    this.aasm((aasm) => {
      aasm.state("foo");
    });
  }
}

export class FooMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("open", { initial: true, beforeExit: "beforeExit" });
      aasm.state("closed", { beforeEnter: "beforeEnter" });
      aasm.state("final");

      aasm.event("close", { success: "successCallback" }, (event) => {
        event.transitions({ from: ["open"], to: ["closed"] });
      });

      aasm.event("null", (event) => {
        event.transitions({ from: ["open"], to: ["closed", "final"], guard: "alwaysFalse" });
      });
    });
  }

  static {
    this.aasm("right", { column: "right" }, (aasm) => {
      aasm.state("green", { initial: true });
      aasm.state("yellow");
      aasm.state("red");

      aasm.event("green", (event) => {
        event.transitions({ from: ["yellow"], to: "green" });
      });
      aasm.event("yellow", (event) => {
        event.transitions({ from: ["green", "red"], to: "yellow" });
      });
      aasm.event("red", (event) => {
        event.transitions({ from: ["yellow"], to: "red" });
      });
    });
  }

  alwaysFalse() {
    return false;
  }

  successCallback() {}

  beforeEnter() {}
  beforeExit() {}
}

export class FooTwoMultiple extends FooMultiple {
  static {
    include(this, AASM);
    this.aasm("left", (aasm) => {
      aasm.state("foo");
    });

    this.aasm("right", (aasm) => {
      aasm.state("bar");
    });
  }
}
