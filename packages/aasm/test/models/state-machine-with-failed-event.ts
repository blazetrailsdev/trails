import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class StateMachineWithFailedEvent extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("init", { initial: true });
      aasm.state("failed");
      aasm.state("sent");

      aasm.event("failed", (event) => {
        event.transitions({ from: "init", to: "failed" });
      });
      aasm.event("send", { before: "callback" }, (event) => {
        event.transitions({ from: "init", to: "sent" });
      });
    });
  }

  callback() {
    return true;
  }
}
