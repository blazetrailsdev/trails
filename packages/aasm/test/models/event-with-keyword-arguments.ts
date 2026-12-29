/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class EventWithKeywordArguments extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("open", { initial: true, column: "status" });
      aasm.state("closed");

      aasm.event("close", (event) => {
        event.before("_beforeClose");
        event.transitions({ from: "open", to: "closed" });
      });

      aasm.event("another_close", (event) => {
        event.before("_beforeAnotherClose");
        event.transitions({ from: "open", to: "closed" });
      });
    });
  }

  _beforeClose({ key: _key }: { key: any }) {}

  _beforeAnotherClose(_foo: any, { key: _key = null }: { key?: any } = {}) {}
}
