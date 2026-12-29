/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class BasicMultiple extends Example {
  static {
    include(this, AASM);
  }

  constructor(options: any = {}) {
    super();
    this._failEventGuard = options.failEventGuard;
    this._failTransitionGuard = options.failTransitionGuard;
    this._log = options.log;
    this.resetData();
  }

  resetData() {
    this._data = [];
  }

  data() {
    return this._data.join(" ");
  }

  static {
    this.aasm("left", (aasm) => {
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

      aasm.event(
        "left_close",
        { before: "beforeEvent", after: "afterEvent", guard: "eventGuard" },
        (event) => {
          event.transitions({
            to: "closed",
            from: ["open"],
            guard: "transitionGuard",
            after: "afterTransition",
          });
        },
      );

      aasm.event("left_open", { before: "beforeEvent", after: "afterEvent" }, (event) => {
        event.transitions({ to: "open", from: "closed" });
      });
    });
  }

  log(text: any) {
    this._data.push(text);
    if (this._log) console.log(text);
  }

  aasmWriteState(...args: unknown[]) {
    this.log(`aasm_write_state(${rbInspect(args)})`);
    return true;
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

  afterTransition() {
    this.log("after_transition");
  }

  beforeEvent() {
    this.log("before_event");
  }
  afterEvent() {
    this.log("after_event");
  }
}
