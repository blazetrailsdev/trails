/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class Basic extends Example {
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
    this.aasm((aasm) => {
      aasm.beforeAllEvents("beforeAllEvents");
      aasm.afterAllEvents("afterAllEvents");
      aasm.ensureOnAllEvents("ensureOnAllEvents");
      aasm.afterAllTransitions("afterAllTransitions");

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
        "close",
        {
          before: "beforeEvent",
          after: "afterEvent",
          guard: "eventGuard",
          beforeSuccess: "eventBeforeSuccess",
          ensure: "ensureEvent",
        },
        (event) => {
          event.transitions({
            to: "closed",
            from: ["open"],
            guard: "transitionGuard",
            after: "afterTransition",
            success: "successTransition",
          });
        },
      );

      aasm.event("open", { before: "beforeEvent", after: "afterEvent" }, (event) => {
        event.transitions({ to: "open", from: "closed" });
      });
    });
  }

  log(text: any) {
    this._data.push(text);
    if (this._log) console.log(text);
  }

  aasmWriteState(..._args: unknown[]) {
    this.log("aasm_write_state");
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

  eventBeforeSuccess() {
    this.log("event_before_success");
  }

  afterAllTransitions() {
    this.log("after_all_transitions");
  }

  beforeAllEvents() {
    this.log("before_all_events");
  }
  beforeEvent() {
    this.log("before_event");
  }
  afterEvent() {
    this.log("after_event");
  }
  afterAllEvents() {
    this.log("after_all_events");
  }

  afterTransition() {
    this.log("after_transition");
  }
  successTransition() {
    this.log("transition_success");
  }

  ensureEvent() {
    this.log("ensure");
  }
  ensureOnAllEvents() {
    this.log("ensure");
  }
}
