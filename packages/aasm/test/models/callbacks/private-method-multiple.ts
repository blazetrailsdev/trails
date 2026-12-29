/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Example } from "../../support/example.js";

export class PrivateMethodMultiple extends Example {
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
      aasm.state("open", { initial: true });
      aasm.state("closed");

      aasm.event("close", { after: "afterEvent" }, (event) => {
        event.transitions({ to: "closed", from: ["open"] });
      });

      aasm.event("open", { after: "afterEvent" }, (event) => {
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

  afterEvent() {
    this.log("after_event");
  }
}
