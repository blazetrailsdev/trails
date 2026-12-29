import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class BasicTwoStateMachinesExample extends Example {
  static {
    include(this, AASM);

    this.aasm("search", (aasm) => {
      aasm.state("initialised", { initial: true });
      aasm.state("queried");
      aasm.state("requested");

      aasm.event("query", (event) => {
        event.transitions({ from: ["initialised", "requested"], to: "queried" });
      });
      aasm.event("request", (event) => {
        event.transitions({ from: "queried", to: "requested" });
      });
    });
  }

  static {
    this.aasm("sync", (aasm) => {
      aasm.state("unsynced", { initial: true });
      aasm.state("synced");

      aasm.event("sync", (event) => {
        event.transitions({ from: "unsynced", to: "synced" });
      });
    });
  }
}
