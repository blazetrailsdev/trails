/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class MultipleTransitionsTransitionGuard extends Example {
  static {
    include(this, AASM);
  }

  constructor(options: any = {}) {
    super();
    this._failEventGuard = options.failEventGuard;
    this._failTransitionGuard = options.failTransitionGuard;
    this._log = options.log;
  }

  static {
    this.aasm((aasm) => {
      aasm.state("open", {
        initial: true,
        beforeEnter: "beforeEnterOpen",
        enter: "enterOpen",
        afterEnter: "afterEnterOpen",
        beforeExit: "beforeExitOpen",
        exit: "exitOpen",
        afterExit: "afterExitOpen",
      });

      aasm.state("closed", {
        beforeEnter: "beforeEnterClosed",
        enter: "enterClosed",
        afterEnter: "afterEnterClosed",
        beforeExit: "beforeExitClosed",
        exit: "exitClosed",
        afterExit: "afterExitClosed",
      });

      aasm.state("failed");

      aasm.event("close", { before: "before", after: "after", guard: "eventGuard" }, (event) => {
        event.transitions({
          to: "closed",
          from: ["open"],
          guard: "transitionGuard",
          after: "transitioning",
          success: "successTransition",
        });
        event.transitions({ to: "failed", from: ["open"] });
      });

      aasm.event("open", { before: "before", after: "after" }, (event) => {
        event.transitions({ to: "open", from: "closed" });
      });
    });
  }

  log(text: any) {
    if (this._log) console.log(text);
  }

  beforeEnterOpen() {
    this.log("before_enter_open");
  }
  enterOpen() {
    this.log("enter_open");
  }
  beforeExitOpen() {
    this.log("before_exit_open");
  }
  afterEnterOpen() {
    this.log("after_enter_open");
  }
  exitOpen() {
    this.log("exit_open");
  }
  afterExitOpen() {
    this.log("after_exit_open");
  }

  beforeEnterClosed() {
    this.log("before_enter_closed");
  }
  enterClosed() {
    this.log("enter_closed");
  }
  beforeExitClosed() {
    this.log("before_exit_closed");
  }
  exitClosed() {
    this.log("exit_closed");
  }
  afterEnterClosed() {
    this.log("after_enter_closed");
  }
  afterExitClosed() {
    this.log("after_exit_closed");
  }

  eventGuard() {
    this.log("event_guard");
    return !this._failEventGuard;
  }
  transitionGuard() {
    this.log("transition_guard");
    return !this._failTransitionGuard;
  }
  transitioning() {
    this.log("transitioning");
  }
  successTransition() {
    this.log("transition success");
  }

  before() {
    this.log("before");
  }
  after() {
    this.log("after");
  }
}
