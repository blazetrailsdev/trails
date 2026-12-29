/* eslint-disable @typescript-eslint/no-explicit-any */
import { SuperClass, SuperClassMultiple } from "./super-class.js";

export class SubClass extends SuperClass {
  static {
    this.aasm().stateMachine.events.foo.options.after = ["afterFooEvent"];
  }

  static {
    this.aasm().stateMachine.globalCallbacks.afterAllTransitions = "afterAllEvent" as never;
  }

  calledAfter: any = null;

  afterFooEvent() {
    this.calledAfter = true;
  }

  afterAllEvent() {}
}

export class SubClassMultiple extends SuperClassMultiple {
  static {
    this.aasm("left").stateMachine.events.foo.options.after = ["leftAfterFooEvent"];
  }
  static {
    this.aasm("right").stateMachine.events.close.options.after = ["rightAfterCloseEvent"];
  }

  static {
    this.aasm("left").stateMachine.globalCallbacks.afterAllTransitions =
      "leftAfterAllEvent" as never;
  }
  static {
    this.aasm("right").stateMachine.globalCallbacks.afterAllTransitions =
      "rightAfterAllEvent" as never;
  }

  leftCalledAfter: any = null;
  rightCalledAfter: any = null;

  leftAfterFooEvent() {
    this.leftCalledAfter = true;
  }

  rightAfterCloseEvent() {
    this.rightCalledAfter = true;
  }

  leftAfterAllEvent() {}

  rightAfterAllEvent() {}
}
