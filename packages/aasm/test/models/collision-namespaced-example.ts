import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class CollisionNamespacedExample extends Example {
  static {
    include(this, AASM);

    this.aasm("work", { namespace: "work" }, (aasm) => {
      aasm.state("idle", { initial: true });
      aasm.state("running");

      aasm.event("start", (event) => {
        event.transitions({ from: "idle", to: "running" });
      });

      aasm.event("stop", (event) => {
        event.transitions({ from: "running", to: "idle" });
      });
    });
  }

  static {
    this.aasm("engine", { namespace: "engine" }, (aasm) => {
      aasm.state("idle", { initial: true });
      aasm.state("running");

      aasm.event("start", (event) => {
        event.transitions({ from: "idle", to: "running" });
      });

      aasm.event("stop", (event) => {
        event.transitions({ from: "running", to: "idle" });
      });
    });
  }
}
