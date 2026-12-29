/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class WithArgs extends Example {
  static {
    include(this, AASM);
  }

  constructor(options: any = {}) {
    super();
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
      aasm.state("open", {
        initial: true,
        beforeEnter: "beforeEnterOpen",
        afterEnter: "afterEnterOpen",
        beforeExit: "beforeExitOpen",
        afterExit: "afterExitOpen",
      });

      aasm.state("closed", {
        beforeEnter: "beforeEnterClosed",
        afterEnter: "afterEnterClosed",
        beforeExit: "beforeExitClosed",
        afterExit: "afterExitClosed",
      });

      aasm.event("close", { before: "before", after: "after" }, (event) => {
        event.transitions({
          to: "closed",
          from: ["open"],
          after: "transitionProc",
          success: "transitionSuccessProc",
        });
      });

      aasm.event("open", { before: "before", after: "after" }, (event) => {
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

  beforeEnterOpen(...args: unknown[]) {
    this.log(`before_enter_open(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  beforeExitOpen(...args: unknown[]) {
    this.log(`before_exit_open(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  afterEnterOpen(...args: unknown[]) {
    this.log(`after_enter_open(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  afterExitOpen(...args: unknown[]) {
    this.log(`after_exit_open(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }

  beforeEnterClosed(...args: unknown[]) {
    this.log(`before_enter_closed(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  beforeExitClosed(...args: unknown[]) {
    this.log(`before_enter_closed(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  afterEnterClosed(...args: unknown[]) {
    this.log(`after_enter_closed(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  afterExitClosed(...args: unknown[]) {
    this.log(`after_exit_closed(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }

  before(arg1: any, ...args: unknown[]) {
    this.log(`before(${rbInspect(arg1)},${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  transitionProc(arg1: any, arg2: any) {
    this.log(`transition_proc(${rbInspect(arg1)},${rbInspect(arg2)})`);
  }
  after(...args: unknown[]) {
    this.log(`after(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
  transitionSuccessProc(...args: unknown[]) {
    this.log(`transition_success(${args.map((arg) => rbInspect(arg)).join(",")})`);
  }
}
