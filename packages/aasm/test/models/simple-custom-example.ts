import { include } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { AASM, Base } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class CustomAASMBase extends Base {
  countTransitionsBang(): void {
    this.klass.aasm({ withKlass: CustomAASMBase }, (aasm) => {
      aasm.afterAllTransitions("incrementTransitionCount");
    });
  }

  requiresGuardsBang(): void {
    rbModDefineMethod(this.klass, "isAuthorizable", function (this: Example) {
      return (this.authorizableCalled = true);
    });

    rbModDefineMethod(this.klass, "isFillable", function (this: Example) {
      return (this.fillableCalled = true);
    });

    rbModDefineMethod(this.klass, "incrementTransitionCount", function (this: Example) {
      this.transitionCount ??= 0;
      this.transitionCount += 1;
    });
  }
}

export class SimpleCustomExample extends Example {
  static {
    include(this, AASM);

    this.aasm({ withKlass: CustomAASMBase }, (aasm) => {
      const custom = aasm as CustomAASMBase;
      custom.requiresGuardsBang();
      custom.countTransitionsBang();

      aasm.state("initialised", { initial: true });
      aasm.state("filled_out");
      aasm.state("authorised");

      aasm.event("fill_out", (event) => {
        event.transitions({ from: "initialised", to: "filled_out", guard: "isFillable" });
      });
      aasm.event("authorise", (event) => {
        event.transitions({ from: "filled_out", to: "authorised", guard: "isAuthorizable" });
      });
    });
  }
}
